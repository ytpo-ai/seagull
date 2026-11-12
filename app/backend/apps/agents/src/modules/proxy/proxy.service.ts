import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { fetch as undiciFetch } from 'undici';
import { getProxyDispatcher } from '@libs/infra';
import { EncryptionUtil } from '../../../../../src/shared/utils/encryption.util';
import { Provider, ProviderDocument } from '../../schemas/provider.schema';
import { ModelRegistry } from '../../schemas/model-registry.schema';
import {
  UpstreamAdapter,
  OpenAICompatibleAdapter,
  AnthropicAdapter,
  GeminiAdapter,
  inlineRemoteImages,
  ChatResponse,
  StreamTransformer,
} from './adapters';

/** 非流式聊天结果 */
export interface ProxyChatResult {
  content: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  finishReason: string | null;
  model: string;
}

/** 流式输出选项 */
export interface StreamOptions {
  onToken: (token: string) => void;
  signal?: AbortSignal;
}

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);

  /** 适配器缓存（按 providerType） */
  private readonly adapterCache = new Map<string, UpstreamAdapter>();

  /**
   * 非流式聊天
   */
  async chat(
    model: ModelRegistry,
    provider: ProviderDocument,
    messages: Array<{
      role: string;
      content: string | Array<{ type: string; [key: string]: unknown }>;
    }>,
    options?: {
      maxTokens?: number;
      temperature?: number;
      topP?: number;
      stop?: string[];
      reasoning?: {
        enabled?: boolean;
        effort?: string;
        verbosity?: string;
      };
    },
  ): Promise<ProxyChatResult> {
    // 1. 解密 API Key
    const apiKey = EncryptionUtil.decrypt(provider.apiKeyCiphertext);

    // 2. 预处理图片 URL → base64
    // 注：非流式也需要处理图片，因为某些模型不支持远程 URL
    try {
      messages = await inlineRemoteImages(messages);
    } catch (err) {
      this.logger.warn(`Image inlining failed: ${err.message}`);
      // 继续使用原始 messages
    }

    // 3. 获取适配器
    const adapter = this.resolveAdapter(provider.type);

    // 4. 构建请求体（OpenAI 标准格式）
    const body: Record<string, unknown> = {
      model: model.model,
      messages,
      stream: false,
    };

    // 推理模型特殊参数
    if (options?.reasoning?.enabled) {
      body.reasoning = {
        enabled: true,
        effort: options.reasoning.effort || 'medium',
        verbosity: options.reasoning.verbosity || 'medium',
      };
    }

    if (options?.maxTokens !== undefined) body.max_tokens = options.maxTokens;
    else if (model.maxTokens) body.max_tokens = model.maxTokens;

    if (options?.temperature !== undefined) body.temperature = options.temperature;
    else if (model.temperature !== undefined) body.temperature = model.temperature;

    if (options?.topP !== undefined) body.top_p = options.topP;
    else if (model.topP !== undefined) body.top_p = model.topP;

    if (options?.stop) body.stop = options.stop;

    // 5. 构建适配器请求
    const request = adapter.buildRequest({
      baseUrl: provider.baseUrl,
      apiKey,
      modelId: model.model,
      body: body as any,
      stream: false,
    });

    // 6. 发送 HTTP 请求
    const response = await this.fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
    });

    // 7. 检查响应状态
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      this.logger.error(`Upstream API error: ${response.status} ${errorText.substring(0, 500)}`);
      throw new HttpException(
        `Upstream API error (${response.status}): ${errorText.substring(0, 200)}`,
        response.status >= 500 ? HttpStatus.BAD_GATEWAY : HttpStatus.BAD_REQUEST,
      );
    }

    // 8. 解析响应
    const responseText = await response.text();
    const parsed = adapter.parseResponse(responseText, model.model);

    return {
      content: parsed.choices[0]?.message?.content || '',
      usage: parsed.usage
        ? {
            promptTokens: parsed.usage.prompt_tokens,
            completionTokens: parsed.usage.completion_tokens,
            totalTokens: parsed.usage.total_tokens,
          }
        : undefined,
      finishReason: parsed.choices[0]?.finish_reason || null,
      model: parsed.model,
    };
  }

  /**
   * 流式聊天（SSE）
   */
  async streamChat(
    model: ModelRegistry,
    provider: ProviderDocument,
    messages: Array<{
      role: string;
      content: string | Array<{ type: string; [key: string]: unknown }>;
    }>,
    options: StreamOptions & {
      maxTokens?: number;
      temperature?: number;
      topP?: number;
      stop?: string[];
      reasoning?: {
        enabled?: boolean;
        effort?: string;
        verbosity?: string;
      };
    },
  ): Promise<ProxyChatResult> {
    // 1. 解密 API Key
    const apiKey = EncryptionUtil.decrypt(provider.apiKeyCiphertext);

    // 2. 预处理图片
    try {
      messages = await inlineRemoteImages(messages);
    } catch (err) {
      this.logger.warn(`Image inlining failed: ${err.message}`);
    }

    // 3. 获取适配器
    const adapter = this.resolveAdapter(provider.type);

    // 4. 构建请求体
    const body: Record<string, unknown> = {
      model: model.model,
      messages,
      stream: true,
    };

    if (options?.reasoning?.enabled) {
      body.reasoning = {
        enabled: true,
        effort: options.reasoning.effort || 'medium',
        verbosity: options.reasoning.verbosity || 'medium',
      };
    }

    if (options?.maxTokens !== undefined) body.max_tokens = options.maxTokens;
    else if (model.maxTokens) body.max_tokens = model.maxTokens;
    if (options?.temperature !== undefined) body.temperature = options.temperature;
    else if (model.temperature !== undefined) body.temperature = model.temperature;
    if (options?.topP !== undefined) body.top_p = options.topP;
    else if (model.topP !== undefined) body.top_p = model.topP;
    if (options?.stop) body.stop = options.stop;

    const request = adapter.buildRequest({
      baseUrl: provider.baseUrl,
      apiKey,
      modelId: model.model,
      body: body as any,
      stream: true,
    });

    // 5. 发送流式请求
    const response = await this.fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      signal: options.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      this.logger.error(`Upstream streaming API error: ${response.status} ${errorText.substring(0, 500)}`);
      throw new HttpException(
        `Upstream streaming API error (${response.status}): ${errorText.substring(0, 200)}`,
        response.status >= 500 ? HttpStatus.BAD_GATEWAY : HttpStatus.BAD_REQUEST,
      );
    }

    // 6. 流式读取并转换
    const transformer = adapter.createStreamTransformer();
    let fullContent = '';
    let usage: { promptTokens: number; completionTokens: number; totalTokens: number } | undefined;
    let finishReason: string | null = null;

    const bodyStream = response.body;
    if (!bodyStream) {
      throw new HttpException('No response body for streaming', HttpStatus.BAD_GATEWAY);
    }

    // 手动逐行读取 SSE 流
    const textDecoder = new TextDecoder();
    let buffer = '';

    try {
      for await (const chunk of bodyStream) {
        // 检查是否被取消
        if (options.signal?.aborted) break;

        const text = textDecoder.decode(chunk as Uint8Array, { stream: true });
        buffer += text;

        const lines = buffer.split('\n');
        // 保留最后一行（可能不完整）
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          // 透传非 data: 的控制行，或由 transformer 处理
          const transformed = transformer.transform(line);
          if (transformed) {
            // 提取 content delta
            if (transformed.startsWith('data:')) {
              const data = transformed.slice(5).trim();
              if (data === '[DONE]') {
                finishReason = finishReason || 'stop';
                continue;
              }
              try {
                const parsed = JSON.parse(data);
                const choice = parsed.choices?.[0];
                if (choice?.delta?.content) {
                  const token = choice.delta.content;
                  fullContent += token;
                  options.onToken(token);
                }
                if (choice?.finish_reason) {
                  finishReason = choice.finish_reason;
                }
                if (parsed.usage) {
                  usage = {
                    promptTokens: parsed.usage.prompt_tokens || 0,
                    completionTokens: parsed.usage.completion_tokens || 0,
                    totalTokens: parsed.usage.total_tokens || 0,
                  };
                }
              } catch {
                // JSON parse error on chunk, ignore
              }
            }
          }
        }
      }

      // 处理缓冲区剩余数据
      if (buffer.trim()) {
        const transformed = transformer.transform(buffer);
        if (transformed && transformed.startsWith('data:')) {
          const data = transformed.slice(5).trim();
          if (data !== '[DONE]') {
            try {
              const parsed = JSON.parse(data);
              const choice = parsed.choices?.[0];
              if (choice?.delta?.content) {
                const token = choice.delta.content;
                fullContent += token;
                options.onToken(token);
              }
              if (choice?.finish_reason) finishReason = choice.finish_reason;
              if (parsed.usage) {
                usage = {
                  promptTokens: parsed.usage.prompt_tokens || 0,
                  completionTokens: parsed.usage.completion_tokens || 0,
                  totalTokens: parsed.usage.total_tokens || 0,
                };
              }
            } catch { /* ignore */ }
          }
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        this.logger.log('Stream aborted');
      } else {
        this.logger.error(`Stream read error: ${err.message}`);
        throw new HttpException(`Stream read error: ${err.message}`, HttpStatus.BAD_GATEWAY);
      }
    }

    return {
      content: fullContent,
      usage,
      finishReason: finishReason || 'stop',
      model: model.model,
    };
  }

  /**
   * 根据 provider type 解析对应的适配器
   */
  private resolveAdapter(type: string): UpstreamAdapter {
    const cached = this.adapterCache.get(type);
    if (cached) return cached;

    let adapter: UpstreamAdapter;
    switch (type) {
      case 'openai-compatible':
        adapter = new OpenAICompatibleAdapter();
        break;
      case 'anthropic':
        adapter = new AnthropicAdapter();
        break;
      case 'gemini':
        adapter = new GeminiAdapter();
        break;
      default:
        throw new HttpException(`Unknown provider type: ${type}`, HttpStatus.BAD_REQUEST);
    }

    this.adapterCache.set(type, adapter);
    return adapter;
  }

  /**
   * HTTP 请求封装（带代理支持）
   */
  private async fetch(
    url: string,
    options: {
      method: string;
      headers: Record<string, string>;
      body?: string;
      signal?: AbortSignal;
    },
  ): Promise<{
    ok: boolean;
    status: number;
    text: () => Promise<string>;
    body: NodeJS.ReadableStream | null;
  }> {
    const dispatcher = getProxyDispatcher();

    const response = await undiciFetch(url, {
      method: options.method,
      headers: options.headers,
      body: options.body,
      signal: options.signal,
      ...(dispatcher ? { dispatcher } : {}),
    } as any);

    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      text: () => response.text(),
      body: response.body as any,
    };
  }
}