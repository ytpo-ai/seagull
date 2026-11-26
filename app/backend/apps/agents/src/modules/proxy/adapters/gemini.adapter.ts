import { ProviderType } from '@libs/contracts';
import {
  UpstreamAdapter,
  BuildRequestInput,
  AdapterRequest,
  ChatResponse,
  StreamTransformer,
} from './adapter.interface';
import { pickCachedTokens } from './usage.util';

/**
 * GeminiAdapter — 处理 Google Gemini generateContent API
 *
 * 协议特点：
 * - POST {baseUrl}/models/{modelId}:generateContent?key={apiKey}
 * - 或 POST {baseUrl}/models/{modelId}:streamGenerateContent?alt=sse&key={apiKey}（流式）
 * - 需要 OpenAI ↔ Gemini 格式转换
 * - 系统提示词使用 systemInstruction 字段
 */
export class GeminiAdapter implements UpstreamAdapter {
  readonly type: ProviderType = 'gemini';

  buildRequest(input: BuildRequestInput): AdapterRequest {
    const { baseUrl, apiKey, modelId, body, stream } = input;

    // 提取 systemInstruction
    let systemInstruction: string | undefined;
    const contents: Array<{ role: string; parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> }> = [];

    for (const msg of body.messages || []) {
      if (msg.role === 'system') {
        const text = this.extractTextContent(msg.content);
        if (text) {
          systemInstruction = systemInstruction ? `${systemInstruction}\n${text}` : text;
        }
        continue;
      }

      // 转换 OpenAI role → Gemini role
      const role = msg.role === 'assistant' ? 'model' : 'user';

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

      if (typeof msg.content === 'string') {
        parts.push({ text: msg.content });
      } else if (Array.isArray(msg.content)) {
        for (const part of msg.content) {
          if (part.type === 'text') {
            parts.push({ text: (part as any).text || '' });
          } else if (part.type === 'image_url') {
            const url: string = (part as any).image_url?.url || (part as any).imageUrl?.url || '';
            if (url.startsWith('data:')) {
              const match = url.match(/^data:([^;]+);base64,(.+)$/);
              if (match) {
                parts.push({
                  inlineData: { mimeType: match[1], data: match[2] },
                });
              }
            }
          }
        }
      }

      if (parts.length > 0) {
        contents.push({ role, parts });
      }
    }

    const requestBody: Record<string, unknown> = { contents };

    if (systemInstruction) {
      requestBody.systemInstruction = { parts: [{ text: systemInstruction }] };
    }

    const generationConfig: Record<string, unknown> = {};
    if (body.max_tokens !== undefined) {
      generationConfig.maxOutputTokens = body.max_tokens;
    }
    if (body.temperature !== undefined) {
      generationConfig.temperature = body.temperature;
    }
    if (body.top_p !== undefined) {
      generationConfig.topP = body.top_p;
    }
    if (body.stop && body.stop.length > 0) {
      generationConfig.stopSequences = body.stop;
    }
    if (Object.keys(generationConfig).length > 0) {
      requestBody.generationConfig = generationConfig;
    }

    // 流式使用 streamGenerateContent 端点
    const action = stream ? 'streamGenerateContent' : 'generateContent';
    const url = `${baseUrl.replace(/\/+$/, '')}/models/${modelId}:${action}?key=${encodeURIComponent(apiKey)}`;
    if (stream) {
      // 使用 SSE 格式
      const streamUrl = `${url}&alt=sse`;
      return {
        url: streamUrl,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      };
    }

    return {
      url,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    };
  }

  parseResponse(text: string, modelId: string): ChatResponse {
    const parsed = JSON.parse(text);

    // Gemini 响应格式：{ candidates: [{ content: { parts: [{ text }], role } }], usageMetadata }
    const candidates = parsed.candidates || [];
    let contentText = '';
    let finishReason: string | null = null;

    if (candidates.length > 0) {
      const candidate = candidates[0];
      const parts = candidate.content?.parts || [];
      contentText = parts
        .filter((p: any) => typeof p.text === 'string')
        .map((p: any) => p.text)
        .join('');

      // 映射 Gemini finishReason → OpenAI finish_reason
      const fr = candidate.finishReason;
      switch (fr) {
        case 'STOP':
          finishReason = 'stop';
          break;
        case 'MAX_TOKENS':
          finishReason = 'length';
          break;
        case 'SAFETY':
          finishReason = 'content_filter';
          break;
        default:
          finishReason = fr || null;
      }
    }

    const usage = parsed.usageMetadata || {};

    return {
      id: `gemini-${Date.now()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: modelId,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: contentText },
          finish_reason:
            (finishReason as 'stop' | 'length' | 'tool_calls' | 'content_filter') || null,
        },
      ],
      usage: {
        prompt_tokens: usage.promptTokenCount || 0,
        completion_tokens: usage.candidatesTokenCount || 0,
        total_tokens: usage.totalTokenCount || 0,
        ...(pickCachedTokens(usage) === undefined ? {} : { cached_tokens: pickCachedTokens(usage) }),
      },
    };
  }

  createStreamTransformer(): StreamTransformer {
    // Gemini SSE 格式 → OpenAI SSE 格式转换
    return {
      transform(line: string): string | null {
        const trimmed = line.trim();
        if (!trimmed) return null;

        if (trimmed.startsWith('data:')) {
          const data = trimmed.slice(5).trim();

          try {
            const parsed = JSON.parse(data);

            // Gemini 流式响应：{ candidates: [{ content: { parts: [{ text }] } }], usageMetadata }
            const candidates = parsed.candidates || [];
            if (candidates.length > 0) {
              const candidate = candidates[0];
              const parts = candidate.content?.parts || [];
              const text = parts
                .filter((p: any) => typeof p.text === 'string')
                .map((p: any) => p.text)
                .join('');

              if (text) {
                const chunk = {
                  id: `gemini-stream-${Date.now()}`,
                  object: 'chat.completion.chunk',
                  created: Math.floor(Date.now() / 1000),
                  model: '',
                  choices: [
                    {
                      index: 0,
                      delta: { role: 'assistant', content: text },
                      finish_reason: null,
                    },
                  ],
                };
                return `data: ${JSON.stringify(chunk)}`;
              }
            }

            // 最后一个 chunk 带 usage
            const usage = parsed.usageMetadata;
            if (usage) {
              const chunk = {
                id: `gemini-stream-${Date.now()}`,
                object: 'chat.completion.chunk',
                created: Math.floor(Date.now() / 1000),
                model: '',
                choices: [
                  {
                    index: 0,
                    delta: {},
                    finish_reason: 'stop',
                  },
                ],
                usage: {
                  prompt_tokens: usage.promptTokenCount || 0,
                  completion_tokens: usage.candidatesTokenCount || 0,
                  total_tokens: usage.totalTokenCount || 0,
                  ...(pickCachedTokens(usage) === undefined ? {} : { cached_tokens: pickCachedTokens(usage) }),
                },
              };
              return `data: ${JSON.stringify(chunk)}`;
            }

            return null;
          } catch {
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
}