import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { fetch as undiciFetch } from 'undici';
import { getProxyDispatcher } from '@libs/infra';
import { WireProtocol, resolveProviderEndpoints } from '@libs/contracts';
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
import type { StandardTool, StandardToolCall } from './adapters/adapter.interface';
import { pickCacheWriteTokens, pickCachedTokens } from './adapters/usage.util';

/** 内部对话消息（含工具调用），与 StandardChatMessage 对齐。 */
type ChatMessage = {
  role: string;
  content: string | Array<{ type: string; [key: string]: unknown }> | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: StandardToolCall[];
  reasoning_content?: string | null;
};

/** 非流式聊天结果 */
export interface ProxyChatResult {
  content: string;
  toolCalls?: Array<{ id: string; name: string; arguments: string }>;
  usage?: ProxyChatUsage;
  finishReason: string | null;
  model: string;
}

/**
 * 一次上游调用的 token 口径（OpenAI 语义）。
 *
 * `promptTokens` 是聚合值，`cachedTokens` / `cacheWriteTokens` 是它的子集；
 * 下游按协议转换成各自口径（OpenAI details、Anthropic cache_* 字段）。
 */
export interface ProxyChatUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  /** 命中 prefix cache 的 prompt token 数。 */
  cachedTokens?: number;
  /** 写入缓存的 prompt token 数（仅 Anthropic 协议上报）。 */
  cacheWriteTokens?: number;
  /** 推理 token 数（output 的子集；OpenAI `output_tokens_details.reasoning_tokens` / `completion_tokens_details.reasoning_tokens`）。 */
  reasoningTokens?: number;
}

/** 一个流式 tool_calls delta（OpenAI 格式，按 index 归并前的原始片段）。 */
export interface StreamToolCallDelta {
  index?: number;
  id?: string;
  type?: 'function';
  function?: { name?: string; arguments?: string };
}

/** 流式输出选项 */
export interface StreamOptions {
  onToken: (token: string) => void;
  onToolCall?: (delta: StreamToolCallDelta) => void;
  signal?: AbortSignal;
}

/** 上游原始透传响应（全协议直通，不做 chat 归一化/解析）。 */
export interface ProxyPassthroughResult {
  ok: boolean;
  status: number;
  headers: Record<string, string>;
  body: AsyncIterable<Uint8Array> | null;
  text: () => Promise<string>;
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
    messages: ChatMessage[],
    options?: {
      maxTokens?: number;
      temperature?: number;
      topP?: number;
      stop?: string[];
      tools?: StandardTool[];
      toolChoice?: string;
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
    if (options?.tools !== undefined && options.tools.length > 0) body.tools = options.tools;
    if (options?.toolChoice !== undefined) body.tool_choice = options.toolChoice;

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

    const choice = parsed.choices[0];
    return {
      content: choice?.message?.content || '',
      ...(choice?.message?.tool_calls
        ? {
            toolCalls: choice.message.tool_calls.map((call) => ({
              id: call.id,
              name: call.function.name,
              arguments: call.function.arguments,
            })),
          }
        : {}),
      usage: parsed.usage
        ? {
            promptTokens: parsed.usage.prompt_tokens,
            completionTokens: parsed.usage.completion_tokens,
            totalTokens: parsed.usage.total_tokens,
            ...(parsed.usage.cached_tokens === undefined ? {} : { cachedTokens: parsed.usage.cached_tokens }),
            ...(parsed.usage.cache_creation_tokens === undefined
              ? {}
              : { cacheWriteTokens: parsed.usage.cache_creation_tokens }),
          }
        : undefined,
      finishReason: choice?.finish_reason || null,
      model: parsed.model,
    };
  }

  /**
   * 流式聊天（SSE）
   */
  async streamChat(
    model: ModelRegistry,
    provider: ProviderDocument,
    messages: ChatMessage[],
    options: StreamOptions & {
      maxTokens?: number;
      temperature?: number;
      topP?: number;
      stop?: string[];
      tools?: StandardTool[];
      toolChoice?: string;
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
      stream_options: { include_usage: true },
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
    if (options?.tools !== undefined && options.tools.length > 0) body.tools = options.tools;
    if (options?.toolChoice !== undefined) body.tool_choice = options.toolChoice;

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
    let usage: ProxyChatUsage | undefined;
    let finishReason: string | null = null;
    const toolCalls = new Map<number, { id: string; name: string; arguments: string }>();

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
                const toolCallDeltas = choice?.delta?.tool_calls;
                this.accumulateToolCalls(toolCallDeltas, toolCalls);
                if (toolCallDeltas !== undefined && options.onToolCall !== undefined) {
                  for (const delta of toolCallDeltas) options.onToolCall(delta);
                }
                if (parsed.usage) {
                  usage = this.normalizeStreamUsage(parsed.usage);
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
              const toolCallDeltas = choice?.delta?.tool_calls;
              this.accumulateToolCalls(toolCallDeltas, toolCalls);
              if (toolCallDeltas !== undefined && options.onToolCall !== undefined) {
                for (const delta of toolCallDeltas) options.onToolCall(delta);
              }
              if (parsed.usage) {
                usage = this.normalizeStreamUsage(parsed.usage);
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
      ...(toolCalls.size > 0
        ? { toolCalls: [...toolCalls.values()].map((call) => ({ id: call.id, name: call.name, arguments: call.arguments })) }
        : {}),
      usage,
      finishReason: finishReason || 'stop',
      model: model.model,
    };
  }

  /**
   * 全协议直通：按 wire 协议把原始请求体转发到上游对应端点，不做 chat 归一化、不解析响应。
   *
   * 调用方负责：鉴权/额度/路由已完成，`body.model` 已替换为上游模型名。
   * 与 `chat`/`streamChat` 的区别：不经过 `responsesToChatRequest`/`anthropicToChatRequest` 翻译，
   * 也不经过 adapter 的 chat↔native 二次转换；响应原样返回（流式透传 body 流，非流式透传 text）。
   */
  async passthrough(
    provider: ProviderDocument,
    protocol: WireProtocol,
    body: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<ProxyPassthroughResult> {
    const apiKey = EncryptionUtil.decrypt(provider.apiKeyCiphertext);
    const { url, headers } = this.buildPassthroughRequest(provider, protocol, apiKey);

    const dispatcher = getProxyDispatcher();
    const response = await undiciFetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
      ...(dispatcher ? { dispatcher } : {}),
    } as any);

    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      headers: this.collectHeaders(response.headers),
      body: response.body as any,
      text: () => response.text(),
    };
  }

  /** 按 wire 协议解析上游端点 URL 与鉴权头（复用渠道多协议 endpoints）。 */
  private buildPassthroughRequest(
    provider: ProviderDocument,
    protocol: WireProtocol,
    apiKey: string,
  ): { url: string; headers: Record<string, string> } {
    const endpoint = resolveProviderEndpoints(provider)[protocol];
    if (!endpoint) {
      throw new HttpException(`渠道不支持协议 ${protocol}`, HttpStatus.BAD_REQUEST);
    }
    const baseUrl = endpoint.baseUrl.replace(/\/+$/, '');

    switch (protocol) {
      case 'chat-completions':
        return {
          url: `${baseUrl}/chat/completions`,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        };
      case 'openai-responses':
        return {
          url: `${baseUrl}/responses`,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        };
      case 'anthropic-messages':
        return {
          url: `${baseUrl}/v1/messages`,
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
        };
      default:
        throw new HttpException(`不支持的 wire 协议: ${protocol}`, HttpStatus.BAD_REQUEST);
    }
  }

  private collectHeaders(headers: unknown): Record<string, string> {
    const out: Record<string, string> = {};
    if (headers && typeof (headers as { forEach?: unknown }).forEach === 'function') {
      (headers as { forEach: (cb: (value: string, key: string) => void) => void }).forEach((value, key) => {
        out[key] = value;
      });
    }
    return out;
  }

  /**
   * 把上游流式 usage 归一化成本服务的 token 口径（含缓存明细）。
   * @param rawUsage - 已由适配器转换到 OpenAI 形状的 usage 对象。
   * @returns 聚合 prompt 口径的 usage。
   */
  private normalizeStreamUsage(rawUsage: unknown): ProxyChatUsage {
    const usage = rawUsage as {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
    const cachedTokens = pickCachedTokens(usage);
    const cacheWriteTokens = pickCacheWriteTokens(usage);
    return {
      promptTokens: usage.prompt_tokens || 0,
      completionTokens: usage.completion_tokens || 0,
      totalTokens: usage.total_tokens || 0,
      ...(cachedTokens === undefined ? {} : { cachedTokens }),
      ...(cacheWriteTokens === undefined ? {} : { cacheWriteTokens }),
    };
  }

  /**
   * 累加一个 SSE chunk 里的 tool_calls delta（按 index 归并 id/name/arguments）。
   */
  private accumulateToolCalls(
    deltas: unknown,
    acc: Map<number, { id: string; name: string; arguments: string }>,
  ): void {
    if (!Array.isArray(deltas)) return;
    for (const delta of deltas) {
      const call = delta as { index?: number; id?: string; function?: { name?: string; arguments?: string } };
      const index = typeof call.index === 'number' ? call.index : 0;
      const current = acc.get(index) ?? { id: '', name: '', arguments: '' };
      if (call.id) current.id = call.id;
      if (call.function?.name) current.name += call.function.name;
      if (call.function?.arguments) current.arguments += call.function.arguments;
      acc.set(index, current);
    }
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