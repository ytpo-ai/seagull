import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ChatMessage } from '../../../../../src/shared/types';
import { ModelPricingService } from './model-pricing.service';
import { ProvidersService } from '../providers/providers.service';
import { ProxyService, ProxyChatResult } from '../proxy';
import { ModelRegistry, ModelRegistryDocument } from '../../schemas/model-registry.schema';

export interface ModelChatResult {
  response: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    reasoningTokens?: number;
    cacheRead?: number;
    cacheWrite?: number;
    totalTokens: number;
  };
  finishReason?: 'stop' | 'tool_calls' | 'length' | 'content_filter';
  cost?: number;
}

export interface ModelChatOptions {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  stop?: string[];
  signal?: AbortSignal;
  providerId?: string; // 渠道 ID（唯一鉴权与上游路由来源）
}

@Injectable()
export class ModelService {
  private readonly logger = new Logger(ModelService.name);

  constructor(
    private readonly modelPricingService: ModelPricingService,
    private readonly providersService: ProvidersService,
    private readonly proxyService: ProxyService,
    @InjectModel(ModelRegistry.name)
    private readonly modelRegistryModel: Model<ModelRegistryDocument>,
  ) {}

  /**
   * 统一聊天入口（渠道驱动）。
   * 所有模型调用必须绑定渠道（providerId），无 providerId 时直接抛错，不再回退旧 Provider。
   */
  async chat(
    modelId: string,
    messages: ChatMessage[],
    options?: ModelChatOptions,
  ): Promise<ModelChatResult> {
    this.assertProviderId(options?.providerId);
    return this.chatViaChannel(modelId, messages, options!);
  }

  /**
   * 流式聊天入口（渠道驱动）。
   */
  async streamingChat(
    modelId: string,
    messages: ChatMessage[],
    onToken: (token: string) => void,
    options?: ModelChatOptions,
  ): Promise<void> {
    this.assertProviderId(options?.providerId);
    await this.streamChatViaChannel(modelId, messages, onToken, options!);
  }

  // ============================================================
  // 渠道驱动私有方法
  // ============================================================

  private assertProviderId(providerId: string | undefined): asserts providerId is string {
    if (!String(providerId || '').trim()) {
      throw new Error('模型未绑定渠道（providerId 缺失），无法调用上游 LLM');
    }
  }

  /**
   * 把 ChatMessage 转为 ProxyService 的标准消息格式。
   * 多模态 ContentPart[] 原样透传（imageUrl → image_url），由 ProxyService 的
   * inlineRemoteImages + Adapter 统一处理图片，避免在中间层字符串化导致能力回退。
   */
  private toStandardMessages(messages: ChatMessage[]): Array<{
    role: 'system' | 'user' | 'assistant';
    content: string | Array<{ type: string; [key: string]: unknown }>;
  }> {
    return messages.map((msg) => ({
      role: msg.role as 'system' | 'user' | 'assistant',
      content: typeof msg.content === 'string'
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content.map((part) => {
              if (part.type === 'text') {
                return { type: 'text' as const, text: part.text };
              }
              if (part.type === 'image_url') {
                const url = String(part.imageUrl?.url || '').trim();
                return {
                  type: 'image_url' as const,
                  image_url: {
                    url,
                    ...(part.imageUrl?.detail ? { detail: part.imageUrl.detail } : {}),
                  },
                };
              }
              // 未知 part 类型兜底，序列化为文本避免丢信息。
              return { type: 'text' as const, text: JSON.stringify(part) };
            })
          : String(msg.content || ''),
    }));
  }

  /**
   * 通过渠道（Provider）调用模型
   */
  private async chatViaChannel(
    modelId: string,
    messages: ChatMessage[],
    options: ModelChatOptions,
  ): Promise<ModelChatResult> {
    // 1. 查模型（从 agent_model_registry）
    const modelDoc = await this.modelRegistryModel.findOne({ id: modelId }).exec();
    if (!modelDoc) {
      throw new Error(`模型 ${modelId} 不存在`);
    }
    if (modelDoc.status === 'disabled') {
      throw new Error(`模型 ${modelId} 已禁用`);
    }

    // 2. 查渠道
    const providerDoc = await this.providersService.getProviderWithKey(options.providerId!);
    if (!providerDoc) {
      throw new Error(`渠道 ${options.providerId} 不存在`);
    }
    if (providerDoc.status !== 'active') {
      throw new Error(`渠道 ${providerDoc.name} 已禁用`);
    }

    // 3. 校验渠道是否支持该模型
    if (
      providerDoc.supportedModels.length > 0 &&
      !providerDoc.supportedModels.includes(modelDoc.id)
    ) {
      this.logger.warn(
        `渠道 ${providerDoc.name} 的 supportedModels 不包含 ${modelDoc.id}，继续尝试调用`,
      );
    }

    // 4. 标准化消息格式（ChatMessage → ProxyService 格式）
    const standardMessages = this.toStandardMessages(messages);

    // 5. 通过代理层调用
    const result = await this.proxyService.chat(
      modelDoc,
      providerDoc,
      standardMessages,
      {
        maxTokens: options?.maxTokens,
        temperature: options?.temperature,
        topP: options?.topP,
        stop: options?.stop,
        reasoning: (options as any)?.reasoning,
      },
    );

    // 6. 计算成本
    const cost = await this.calculateChannelCost(modelDoc, result);

    return this.toModelChatResult(result, cost);
  }

  /**
   * 通过渠道流式调用
   */
  private async streamChatViaChannel(
    modelId: string,
    messages: ChatMessage[],
    onToken: (token: string) => void,
    options: ModelChatOptions,
  ): Promise<void> {
    const modelDoc = await this.modelRegistryModel.findOne({ id: modelId }).exec();
    if (!modelDoc || modelDoc.status === 'disabled') {
      throw new Error(`模型 ${modelId} 不可用`);
    }

    const providerDoc = await this.providersService.getProviderWithKey(options.providerId!);
    if (!providerDoc || providerDoc.status !== 'active') {
      throw new Error(`渠道不可用`);
    }

    const standardMessages = this.toStandardMessages(messages);

    await this.proxyService.streamChat(modelDoc, providerDoc, standardMessages, {
      onToken,
      maxTokens: options?.maxTokens,
      temperature: options?.temperature,
      topP: options?.topP,
      stop: options?.stop,
      signal: options?.signal,
      reasoning: (options as any)?.reasoning,
    });
  }

  /**
   * 计算渠道驱动的成本
   */
  private async calculateChannelCost(
    modelDoc: ModelRegistry,
    result: ProxyChatResult,
  ): Promise<number | undefined> {
    if (!result.usage) return undefined;

    const providerName = modelDoc.provider || modelDoc.category || '';
    const pricing = await this.modelPricingService.getPricing(providerName, modelDoc.model);
    if (!pricing) return undefined;

    return this.modelPricingService.calculateCost(pricing, {
      input: result.usage.promptTokens,
      output: result.usage.completionTokens,
    });
  }

  /**
   * 转换 ProxyChatResult → ModelChatResult
   */
  private toModelChatResult(
    result: ProxyChatResult,
    cost?: number,
  ): ModelChatResult {
    return {
      response: result.content,
      usage: result.usage
        ? {
            // 缓存命中/写入是聚合 prompt 的子集，这里拆成互斥桶交给 runtime 持久化。
            inputTokens: Math.max(
              0,
              result.usage.promptTokens - (result.usage.cachedTokens ?? 0) - (result.usage.cacheWriteTokens ?? 0),
            ),
            outputTokens: result.usage.completionTokens,
            totalTokens: result.usage.totalTokens,
            ...(result.usage.cachedTokens === undefined ? {} : { cacheRead: result.usage.cachedTokens }),
            ...(result.usage.cacheWriteTokens === undefined ? {} : { cacheWrite: result.usage.cacheWriteTokens }),
          }
        : undefined,
      finishReason: this.normalizeFinishReason(result.finishReason),
      cost,
    };
  }

  private normalizeFinishReason(
    reason: unknown,
  ): ModelChatResult['finishReason'] {
    if (typeof reason !== 'string' || !reason.trim()) return undefined;
    const normalized = reason.trim().toLowerCase();
    if (
      normalized === 'stop' ||
      normalized === 'tool_calls' ||
      normalized === 'length' ||
      normalized === 'content_filter'
    ) {
      return normalized as ModelChatResult['finishReason'];
    }
    if (normalized === 'tool-calls') return 'tool_calls';
    return undefined;
  }
}
