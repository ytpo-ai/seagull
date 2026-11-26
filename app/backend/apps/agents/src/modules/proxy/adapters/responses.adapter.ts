import { WireProtocol } from '@libs/contracts';
import {
  UpstreamAdapter,
  BuildRequestInput,
  AdapterRequest,
  ChatResponse,
  StreamTransformer,
  StandardRequestBody,
  StandardToolCall,
} from './adapter.interface';
import { pickCachedTokens } from './usage.util';

/**
 * ResponsesAdapter — 处理 OpenAI Responses API（`/responses`）的渠道。
 *
 * 协议特点：
 * - POST {baseUrl}/responses
 * - Authorization: Bearer {apiKey}
 * - 内部 OpenAI chat 标准 → Responses `input` items；Responses `output` → 内部 ChatResponse。
 */

/** 提取标准消息文本（string 直通，数组取 text）。 */
function extractText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part !== null && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
      .filter(Boolean)
      .join('');
  }
  return '';
}

export class ResponsesAdapter implements UpstreamAdapter {
  readonly type: WireProtocol = 'openai-responses';

  buildRequest(input: BuildRequestInput): AdapterRequest {
    const { baseUrl, apiKey, modelId, body, stream } = input;

    const inputItems: Array<Record<string, unknown>> = [];
    let instructions: string | undefined;

    for (const msg of body.messages ?? []) {
      if (msg.role === 'system') {
        const text = extractText(msg.content);
        if (text) instructions = instructions ? `${instructions}\n${text}` : text;
        continue;
      }
      if (msg.role === 'tool') {
        inputItems.push({ type: 'function_call_output', call_id: msg.tool_call_id ?? '', output: extractText(msg.content) });
        continue;
      }
      if (msg.role === 'assistant' && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
        const text = extractText(msg.content);
        if (text) {
          inputItems.push({ type: 'message', role: 'assistant', content: [{ type: 'input_text', text }] });
        }
        for (const call of msg.tool_calls) {
          inputItems.push({
            type: 'function_call',
            call_id: call.id,
            name: call.function.name,
            arguments: call.function.arguments,
          });
        }
        continue;
      }
      const text = extractText(msg.content);
      if (text || msg.role === 'user') {
        inputItems.push({
          type: 'message',
          role: msg.role === 'assistant' ? 'assistant' : 'user',
          content: [{ type: 'input_text', text }],
        });
      }
    }

    const requestBody: Record<string, unknown> = {
      model: modelId,
      input: inputItems,
      stream: stream ?? false,
    };
    if (instructions) requestBody.instructions = instructions;
    if (body.max_tokens !== undefined) requestBody.max_output_tokens = body.max_tokens;
    if (body.temperature !== undefined) requestBody.temperature = body.temperature;
    if (body.top_p !== undefined) requestBody.top_p = body.top_p;
    if (Array.isArray(body.tools) && body.tools.length > 0) {
      requestBody.tools = body.tools.map((tool) => ({
        type: 'function',
        name: tool.function.name,
        ...(tool.function.description === undefined ? {} : { description: tool.function.description }),
        ...(tool.function.parameters === undefined ? {} : { parameters: tool.function.parameters }),
      }));
    }

    const url = `${baseUrl.replace(/\/+$/, '')}/responses`;

    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
    };
  }

  parseResponse(text: string, modelId: string): ChatResponse {
    const parsed = JSON.parse(text);

    let contentText = '';
    const toolCalls: StandardToolCall[] = [];
    const output = Array.isArray(parsed.output) ? parsed.output : [];
    for (const item of output) {
      if (item?.type === 'message') {
        const parts = Array.isArray(item.content) ? item.content : [];
        for (const part of parts) {
          if ((part.type === 'output_text' || part.type === 'text') && typeof part.text === 'string') {
            contentText += part.text;
          }
        }
      } else if (item?.type === 'function_call' && typeof item.name === 'string') {
        toolCalls.push({
          id: String(item.call_id ?? item.id ?? ''),
          type: 'function',
          function: {
            name: item.name,
            arguments: typeof item.arguments === 'string' ? item.arguments : JSON.stringify(item.arguments ?? {}),
          },
        });
      }
    }

    return {
      id: parsed.id || `resp_${Date.now()}`,
      object: 'chat.completion',
      created: parsed.created_at || Math.floor(Date.now() / 1000),
      model: parsed.model || modelId,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: contentText || null,
            ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
          },
          finish_reason: this.mapFinishReason(output),
        },
      ],
      usage: parsed.usage
        ? {
            prompt_tokens: parsed.usage.input_tokens || 0,
            completion_tokens: parsed.usage.output_tokens || 0,
            total_tokens: parsed.usage.total_tokens || 0,
            ...(pickCachedTokens(parsed.usage) === undefined
              ? {}
              : { cached_tokens: pickCachedTokens(parsed.usage) }),
          }
        : undefined,
    };
  }

  createStreamTransformer(): StreamTransformer {
    let buffer = '';
    let usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; cached_tokens?: number } = {};

    return {
      transform(line: string): string | null {
        const trimmed = line.trim();
        if (!trimmed) return null;

        // Responses SSE 格式：event: {type}\ndata: {...}
        if (trimmed.startsWith('event:')) {
          buffer = trimmed;
          return null;
        }
        if (trimmed.startsWith('data:')) {
          const data = trimmed.slice(5).trim();
          const eventType = buffer.startsWith('event:') ? buffer.slice(6).trim() : '';
          buffer = '';
          if (data === '[DONE]') return 'data: [DONE]';
          try {
            const parsed = JSON.parse(data);
            switch (eventType) {
              case 'response.output_text.delta': {
                const chunk = {
                  id: `chatcmpl-stream-${Date.now()}`,
                  object: 'chat.completion.chunk',
                  created: Math.floor(Date.now() / 1000),
                  model: '',
                  choices: [{ index: 0, delta: { content: parsed.delta ?? '' }, finish_reason: null }],
                };
                return `data: ${JSON.stringify(chunk)}`;
              }
              case 'response.completed': {
                if (parsed.response?.usage) {
                  usage = {
                    prompt_tokens: parsed.response.usage.input_tokens || 0,
                    completion_tokens: parsed.response.usage.output_tokens || 0,
                    total_tokens: parsed.response.usage.total_tokens || 0,
                    ...(pickCachedTokens(parsed.response.usage) === undefined
                      ? {}
                      : { cached_tokens: pickCachedTokens(parsed.response.usage) }),
                  };
                }
                const chunk = {
                  id: `chatcmpl-stream-${Date.now()}`,
                  object: 'chat.completion.chunk',
                  created: Math.floor(Date.now() / 1000),
                  model: '',
                  choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
                  usage,
                };
                return `data: ${JSON.stringify(chunk)}`;
              }
              default:
                return null;
            }
          } catch {
            return null;
          }
        }
        return null;
      },
    };
  }

  /** 从 Responses output items 推断 finish_reason。 */
  private mapFinishReason(output: Array<{ type?: string }>): 'stop' | 'length' | 'tool_calls' | 'content_filter' | null {
    const hasToolCall = output.some((item) => item?.type === 'function_call');
    if (hasToolCall) return 'tool_calls';
    return 'stop';
  }
}
