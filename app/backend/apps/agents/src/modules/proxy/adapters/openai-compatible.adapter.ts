import { ProviderType } from '@libs/contracts';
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
 * OpenAICompatibleAdapter — 处理兼容 OpenAI Chat Completions API 的渠道
 *
 * 适用厂商：OpenAI, DeepSeek, Alibaba(Qwen), Moonshot(Kimi), xAI(Grok),
 *           MiniMax, ZhipuAI(GLM), Mistral, Doubao, 百炼 Token Plan
 *
 * 协议特点：
 * - POST {baseUrl}/chat/completions
 * - Authorization: Bearer {apiKey}
 * - 请求/响应格式与 OpenAI 一致，直接透传
 */
export class OpenAICompatibleAdapter implements UpstreamAdapter {
  readonly type: ProviderType = 'openai-compatible';

  buildRequest(input: BuildRequestInput): AdapterRequest {
    const { baseUrl, apiKey, body, stream } = input;

    // 确保 stream 设置正确
    const requestBody: StandardRequestBody = {
      ...body,
      stream: stream ?? false,
    };

    const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
    };
  }

  parseResponse(text: string, _modelId: string): ChatResponse {
    const parsed = JSON.parse(text);

    // 标准化 choices 中的 message 结构
    const choices = (parsed.choices || []).map((choice: any) => ({
      index: choice.index ?? 0,
      message: {
        role: 'assistant' as const,
        content: this.normalizeContent(choice.message),
        tool_calls: this.normalizeToolCalls(choice.message?.tool_calls),
      },
      finish_reason: choice.finish_reason || null,
    }));

    return {
      id: parsed.id || `chatcmpl-${Date.now()}`,
      object: parsed.object || 'chat.completion',
      created: parsed.created || Math.floor(Date.now() / 1000),
      model: parsed.model || _modelId,
      choices,
      usage: parsed.usage
        ? {
            prompt_tokens: parsed.usage.prompt_tokens || 0,
            completion_tokens: parsed.usage.completion_tokens || 0,
            total_tokens: parsed.usage.total_tokens || 0,
            ...(pickCachedTokens(parsed.usage) === undefined
              ? {}
              : { cached_tokens: pickCachedTokens(parsed.usage) }),
          }
        : undefined,
    };
  }

  createStreamTransformer(): StreamTransformer {
    // OpenAI-compatible 协议 SSE 格式透传
    return {
      transform(line: string): string | null {
        const trimmed = line.trim();
        if (!trimmed) return null;

        // 透传 data: 行
        if (trimmed.startsWith('data:')) {
          const data = trimmed.slice(5).trim();
          if (data === '[DONE]') return 'data: [DONE]';
          return `data: ${data}`;
        }

        // 跳过其他行（如 event:, id: 等）
        return null;
      },
    };
  }

  private normalizeContent(message: any): string | null {
    const content = message?.content;
    if (typeof content === 'string') return content;
    if (content === null || content === undefined) return null;
    return JSON.stringify(content);
  }

  private normalizeToolCalls(raw: unknown): StandardToolCall[] | undefined {
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    const calls = raw
      .filter((call: any) => call?.type === 'function' && call?.function?.name)
      .map((call: any) => ({
        id: String(call.id ?? ''),
        type: 'function' as const,
        function: {
          name: String(call.function.name),
          arguments: typeof call.function.arguments === 'string' ? call.function.arguments : JSON.stringify(call.function.arguments ?? {}),
        },
      }));
    return calls.length > 0 ? calls : undefined;
  }
}
