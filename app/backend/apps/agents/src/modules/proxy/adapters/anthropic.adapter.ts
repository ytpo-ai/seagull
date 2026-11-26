import { ProviderType } from '@libs/contracts';
import {
  UpstreamAdapter,
  BuildRequestInput,
  AdapterRequest,
  ChatResponse,
  StreamTransformer,
  StandardRequestBody,
} from './adapter.interface';
import { aggregatePromptTokens, pickCacheWriteTokens, pickCachedTokens } from './usage.util';

/**
 * AnthropicAdapter — 处理 Anthropic Messages API 协议
 *
 * 协议特点：
 * - POST {baseUrl}/v1/messages
 * - Header: x-api-key: {apiKey}
 * - anthropic-version: 2023-06-01
 * - System prompt 从 messages 提取到顶层 system 字段
 * - Content 需从 OpenAI 格式转换为 Anthropic ContentBlock 格式
 */
export class AnthropicAdapter implements UpstreamAdapter {
  readonly type: ProviderType = 'anthropic';

  buildRequest(input: BuildRequestInput): AdapterRequest {
    const { baseUrl, apiKey, modelId, body, stream } = input;

    // 提取 system 消息
    let systemPrompt: string | undefined;
    const anthropicMessages: Array<{ role: string; content: unknown }> = [];

    for (const msg of body.messages || []) {
      if (msg.role === 'system') {
        const text = this.extractTextContent(msg.content);
        if (text) {
          systemPrompt = systemPrompt ? `${systemPrompt}\n${text}` : text;
        }
        continue;
      }

      // 转换 user/assistant 消息
      anthropicMessages.push({
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: this.convertContent(msg.content),
      });
    }

    const requestBody: Record<string, unknown> = {
      model: modelId,
      messages: anthropicMessages,
      max_tokens: body.max_tokens || 4096,
      stream: stream ?? false,
    };

    if (systemPrompt) {
      requestBody.system = systemPrompt;
    }
    if (body.temperature !== undefined) {
      requestBody.temperature = body.temperature;
    }
    if (body.top_p !== undefined) {
      requestBody.top_p = body.top_p;
    }
    if (body.stop) {
      requestBody.stop_sequences = body.stop;
    }

    const url = `${baseUrl.replace(/\/+$/, '')}/v1/messages`;

    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(requestBody),
    };
  }

  parseResponse(text: string, modelId: string): ChatResponse {
    const parsed = JSON.parse(text);

    // Anthropic content 可能是 string 或 ContentBlock[]
    let contentText = '';
    const content = parsed.content;
    if (typeof content === 'string') {
      contentText = content;
    } else if (Array.isArray(content)) {
      contentText = content
        .filter((block: any) => block.type === 'text')
        .map((block: any) => block.text)
        .join('\n');
    }

    return {
      id: parsed.id || `msg_${Date.now()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: parsed.model || modelId,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: contentText,
          },
          finish_reason: this.mapStopReason(parsed.stop_reason),
        },
      ],
      usage: parsed.usage
        ? {
            // Anthropic 的 input_tokens 不含缓存读写，这里统一成 OpenAI 聚合口径。
            prompt_tokens: aggregatePromptTokens(parsed.usage),
            completion_tokens: parsed.usage.output_tokens || 0,
            total_tokens: aggregatePromptTokens(parsed.usage) + (parsed.usage.output_tokens || 0),
            ...(pickCachedTokens(parsed.usage) === undefined
              ? {}
              : { cached_tokens: pickCachedTokens(parsed.usage) }),
            ...(pickCacheWriteTokens(parsed.usage) === undefined
              ? {}
              : { cache_creation_tokens: pickCacheWriteTokens(parsed.usage) }),
          }
        : undefined,
    };
  }

  createStreamTransformer(): StreamTransformer {
    // Anthropic SSE → OpenAI SSE 转换
    let buffer = '';
    let usage: {
      input_tokens?: number;
      output_tokens?: number;
      cache_read_input_tokens?: number;
      cache_creation_input_tokens?: number;
    } = {};

    return {
      transform(line: string): string | null {
        const trimmed = line.trim();
        if (!trimmed) return null;

        // Anthropic SSE 格式：event: {type}\ndata: {...}
        if (trimmed.startsWith('event:')) {
          buffer = trimmed;
          return null;
        }

        if (trimmed.startsWith('data:')) {
          const data = trimmed.slice(5).trim();
          const eventType = buffer.startsWith('event:')
            ? buffer.slice(6).trim()
            : 'content_block_delta';
          buffer = '';

          try {
            const parsed = JSON.parse(data);

            switch (eventType) {
              case 'message_start': {
                // 消息开始，包含 usage 信息
                if (parsed.message?.usage) {
                  usage = parsed.message.usage;
                }
                return null;
              }

              case 'content_block_delta': {
                // 内容增量
                if (parsed.delta?.type === 'text_delta' && parsed.delta.text) {
                  const chunk = {
                    id: `chatcmpl-stream-${Date.now()}`,
                    object: 'chat.completion.chunk',
                    created: Math.floor(Date.now() / 1000),
                    model: '',
                    choices: [
                      {
                        index: parsed.index ?? 0,
                        delta: { role: 'assistant', content: parsed.delta.text },
                        finish_reason: null,
                      },
                    ],
                  };
                  return `data: ${JSON.stringify(chunk)}`;
                }
                return null;
              }

              case 'message_delta': {
                // 消息结束时发送 stop 和 usage
                if (parsed.usage) {
                  usage = { ...usage, ...parsed.usage };
                }
                const chunk = {
                  id: `chatcmpl-stream-${Date.now()}`,
                  object: 'chat.completion.chunk',
                  created: Math.floor(Date.now() / 1000),
                  model: '',
                  choices: [
                    {
                      index: 0,
                      delta: {},
                      finish_reason: this.mapStopReason(parsed.delta?.stop_reason),
                    },
                  ],
                };
                return `data: ${JSON.stringify(chunk)}`;
              }

              case 'message_stop': {
                // 发送 usage 后结束
                const usageChunk = {
                  id: `chatcmpl-stream-${Date.now()}`,
                  object: 'chat.completion.chunk',
                  created: Math.floor(Date.now() / 1000),
                  model: '',
                  choices: [{ index: 0, delta: {}, finish_reason: null }],
                  usage: usage
                    ? {
                        prompt_tokens: aggregatePromptTokens(usage),
                        completion_tokens: usage.output_tokens || 0,
                        total_tokens: aggregatePromptTokens(usage) + (usage.output_tokens || 0),
                        ...(pickCachedTokens(usage) === undefined
                          ? {}
                          : { prompt_tokens_details: { cached_tokens: pickCachedTokens(usage) } }),
                        ...(pickCacheWriteTokens(usage) === undefined
                          ? {}
                          : { cache_creation_tokens: pickCacheWriteTokens(usage) }),
                      }
                    : undefined,
                };
                return `data: ${JSON.stringify(usageChunk)}`;
              }

              case 'error': {
                if (parsed.error) {
                  return `data: ${JSON.stringify({ error: parsed.error })}`;
                }
                return null;
              }

              default:
                return null;
            }
          } catch {
            // JSON 解析失败，忽略
            return null;
          }
        }

        return null;
      },
    };
  }

  // ============================================================
  // 辅助方法
  // ============================================================

  /**
   * 将 OpenAI 格式的 content 转换为 Anthropic ContentBlock 数组
   */
  private convertContent(
    content: string | Array<{ type: string; [key: string]: unknown }>,
  ): string | Array<{ type: string; [key: string]: unknown }> {
    if (typeof content === 'string') {
      return content;
    }

    if (!Array.isArray(content)) {
      return String(content || '');
    }

    // 已经是 ContentBlock 格式（image/text），直接返回
    const anthropicBlocks = content
      .map((part) => {
        if (part.type === 'text') {
          return { type: 'text', text: (part as any).text || '' };
        }
        if (part.type === 'image_url') {
          const imgPart = part as any;
          const url: string = imgPart.image_url?.url || imgPart.imageUrl?.url || '';
          // 处理 data URL
          if (url.startsWith('data:')) {
            const match = url.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              return {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: match[1],
                  data: match[2],
                },
              };
            }
          }
          // 远程 URL 应在上层预处理为 data URL，这里直接透传
          return {
            type: 'image',
            source: {
              type: 'url',
              url,
            },
          };
        }
        return null;
      })
      .filter(Boolean);

    return anthropicBlocks as Array<{ type: string; [key: string]: unknown }>;
  }

  private extractTextContent(
    content: string | Array<{ type: string; [key: string]: unknown }>,
  ): string {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .filter((c) => c.type === 'text')
        .map((c) => (c as any).text || '')
        .join('\n');
    }
    return '';
  }

  private mapStopReason(
    reason?: string,
  ): 'stop' | 'length' | 'tool_calls' | 'content_filter' | null {
    switch (reason) {
      case 'end_turn':
        return 'stop';
      case 'max_tokens':
        return 'length';
      case 'stop_sequence':
        return 'stop';
      case 'tool_use':
        return 'tool_calls';
      default:
        return null;
    }
  }
}