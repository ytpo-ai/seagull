import { Injectable, Logger } from '@nestjs/common';
import {
  AIV2Provider,
  AnthropicProvider,
  BaseAIProvider,
  GoogleAIProvider,
  OpenAIProvider,
  ProviderChatResult,
} from '@libs/models';
import { AIModel, ChatMessage } from '../../../../../src/shared/types';
import { ModelPricingService } from './model-pricing.service';
import { ProvidersService } from '../providers/providers.service';
import { ProxyService, ProxyChatResult } from '../proxy';
import { ModelRegistry, ModelRegistryDocument } from '../../schemas/model-registry.schema';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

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
  // 新增：渠道驱动相关
  providerId?: string; // 渠道 ID（新架构）
  customApiKey?: string; // 自定义 API Key（覆盖渠道 Key）
}

@Injectable()
export class ModelService {
  private readonly logger = new Logger(ModelService.name);
  /** @deprecated 旧 V1/V2 Provider 注册表，仅用于存量兼容 */
  private providers = new Map<string, BaseAIProvider>();

  constructor(
    private readonly modelPricingService: ModelPricingService,
    private readonly providersService: ProvidersService,
    private readonly proxyService: ProxyService,
    @InjectModel(ModelRegistry.name)
    private readonly modelRegistryModel: Model<ModelRegistryDocument>,
  ) {}

  // ============================================================
  // 旧接口（保留向后兼容，标记 deprecated）
  // ============================================================

  /** @deprecated 请使用渠道驱动的新接口；本方法仅用于存量兼容 */
  ensureProvider(model: AIModel): void {
    if (!this.providers.has(model.id)) {
      this.registerProvider(model);
    }
  }

  /** @deprecated 请使用渠道驱动的新接口；本方法仅用于存量兼容 */
  registerProvider(model: AIModel, apiKey?: string): void {
    let provider: BaseAIProvider;
    const normalizedProvider = (model.provider || '').toLowerCase().trim();
    const useV2 = this.shouldUseAIV2Provider(model);

    if (useV2) {
      provider = new AIV2Provider(model, apiKey);
      this.providers.set(model.id, provider);
      this.logger.log(`[deprecated] model=${model.model} provider=${normalizedProvider} route=v2`);
      return;
    }

    switch (normalizedProvider) {
      case 'openai':
        provider = new OpenAIProvider(model, apiKey);
        break;
      case 'anthropic':
        provider = new AnthropicProvider(model, apiKey);
        break;
      case 'google':
        provider = new GoogleAIProvider(model, apiKey);
        break;
      default:
        provider = this.createGenericProvider(model);
        break;
    }

    this.providers.set(model.id, provider);
    this.logger.log(`[deprecated] model=${model.model} provider=${normalizedProvider} route=v1`);
  }

  /** @deprecated 请使用渠道驱动的新接口；本方法仅用于存量兼容 */
  ensureProviderWithKey(model: AIModel, apiKey?: string): void {
    if (apiKey) {
      this.registerProvider(model, apiKey);
      return;
    }
    if (!this.providers.has(model.id)) {
      this.registerProvider(model);
    }
  }

  // ============================================================
  // 新接口（渠道驱动）
  // ============================================================

  /**
   * 统一聊天入口：自动判断新/旧调用方式
   *
   * 新架构（渠道驱动）：
   *   - 通过 providerId 解析渠道配置 + API Key
   *   - 通过 ProxyService 统一调用上游
   *
   * 旧架构（存量兼容）：
   *   - 无 providerId 时回退到 V1/V2 Provider 注册表
   */
  async chat(
    modelId: string,
    messages: ChatMessage[],
    options?: ModelChatOptions,
  ): Promise<ModelChatResult> {
    // 新架构：渠道驱动
    if (options?.providerId) {
      return this.chatViaChannel(modelId, messages, options);
    }

    // 旧架构：存量兼容
    return this.chatViaLegacyProvider(modelId, messages, options);
  }

  /**
   * 流式聊天入口
   */
  async streamingChat(
    modelId: string,
    messages: ChatMessage[],
    onToken: (token: string) => void,
    options?: ModelChatOptions,
  ): Promise<void> {
    // 新架构：渠道驱动
    if (options?.providerId) {
      await this.streamChatViaChannel(modelId, messages, onToken, options);
      return;
    }

    // 旧架构：存量兼容
    const provider = this.getProvider(modelId);
    await provider.streamingChat(messages, onToken as any, options as any);
  }

  /**
   * 获取可用模型列表
   */
  getAvailableModels(): AIModel[] {
    return Array.from(this.providers.values()).map((provider) => provider.modelInfo);
  }

  /**
   * 初始化默认模型（旧架构 legacy）
   */
  initializeDefaultModels(): void {
    const defaultModels: AIModel[] = [
      {
        id: 'gpt-4-turbo',
        name: 'GPT-4 Turbo',
        provider: 'openai',
        model: 'gpt-4-turbo-preview',
        maxTokens: 4096,
        temperature: 0.7,
      },
      {
        id: 'claude-sonnet-4-6',
        name: 'Claude Sonnet 4.6',
        provider: 'anthropic',
        model: 'claude-sonnet-4-6',
        maxTokens: 64000,
        temperature: 0.7,
      },
      {
        id: 'gemini-pro',
        name: 'Gemini Pro',
        provider: 'google',
        model: 'gemini-pro',
        maxTokens: 4096,
        temperature: 0.7,
      },
    ];

    defaultModels.forEach((model) => this.registerProvider(model));
  }

  // ============================================================
  // 旧架构私有方法
  // ============================================================

  private async chatViaLegacyProvider(
    modelId: string,
    messages: ChatMessage[],
    options?: ModelChatOptions,
  ): Promise<ModelChatResult> {
    const provider = this.getProvider(modelId);
    const result = await provider.chatWithMeta(messages, options as any);
    const providerName = String(provider.modelInfo.provider || '').toLowerCase();
    const usage = this.normalizeUsage(providerName, result.usage);

    let cost =
      typeof result.cost === 'number' && Number.isFinite(result.cost)
        ? result.cost
        : undefined;
    if (cost === undefined && usage) {
      const pricing = await this.modelPricingService.getPricing(
        providerName,
        provider.modelInfo.model,
      );
      if (pricing) {
        cost = this.modelPricingService.calculateCost(pricing, {
          input: usage.inputTokens,
          output: usage.outputTokens,
          reasoning: usage.reasoningTokens,
          cacheRead: usage.cacheRead,
          cacheWrite: usage.cacheWrite,
        });
      }
    }

    return {
      response: result.response,
      usage,
      finishReason: this.normalizeFinishReason(result.finishReason),
      cost,
    };
  }

  private getProvider(modelId: string): BaseAIProvider {
    const provider = this.providers.get(modelId);
    if (!provider) {
      throw new Error(`Provider not found for model: ${modelId}`);
    }
    return provider;
  }

  // ============================================================
  // 新架构私有方法（渠道驱动）
  // ============================================================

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
    const modelActualName = modelDoc.model;
    if (
      providerDoc.supportedModels.length > 0 &&
      !providerDoc.supportedModels.includes(modelDoc.id)
    ) {
      this.logger.warn(
        `渠道 ${providerDoc.name} 的 supportedModels 不包含 ${modelDoc.id}，继续尝试调用`,
      );
    }

    // 4. 标准化消息格式（ChatMessage → ProxyService 格式）
    const standardMessages = messages.map((msg) => ({
      role: msg.role as 'system' | 'user' | 'assistant',
      content: typeof msg.content === 'string'
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content.map((part) => ({
              type: 'text' as const,
              text: (part as any).text || JSON.stringify(part),
            }))
          : String(msg.content || ''),
    }));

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

    const standardMessages = messages.map((msg) => ({
      role: msg.role as 'system' | 'user' | 'assistant',
      content: typeof msg.content === 'string'
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content.map((part) => ({
              type: 'text' as const,
              text: (part as any).text || JSON.stringify(part),
            }))
          : String(msg.content || ''),
    }));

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

  // ============================================================
  // 共享工具方法
  // ============================================================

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

  private normalizeUsage(
    providerName: string,
    usage: ProviderChatResult['usage'],
  ): ModelChatResult['usage'] {
    if (!usage) return undefined;

    const inputTokens = Number(usage.inputTokens || 0);
    const outputTokens = Number(usage.outputTokens || 0);
    const reasoningTokens = Number(usage.reasoningTokens || 0) || undefined;
    const cacheRead = Number(usage.cachedInputTokens || 0) || undefined;
    const cacheWrite = Number(usage.cacheWriteTokens || 0) || undefined;

    const cacheInInputProviders = new Set(['openai', 'openrouter']);
    const includesCacheInInput = cacheInInputProviders.has(providerName.toLowerCase());
    const adjustedInputTokens = includesCacheInInput
      ? Math.max(0, inputTokens - (cacheRead || 0) - (cacheWrite || 0))
      : inputTokens;

    const totalTokens =
      adjustedInputTokens + outputTokens + (reasoningTokens || 0) + (cacheRead || 0) + (cacheWrite || 0);

    return { inputTokens: adjustedInputTokens, outputTokens, reasoningTokens, cacheRead, cacheWrite, totalTokens };
  }

  private shouldUseAIV2Provider(model: AIModel): boolean {
    const provider = String(model.provider || '').toLowerCase().trim();

    if (['alibaba', 'qwen', 'moonshotai', 'moonshot', 'kimi', 'deepseek'].includes(provider)) {
      return true;
    }

    const enabled = String(process.env.LLM_PROVIDER_V2_ENABLED || '').toLowerCase();
    if (!['1', 'true', 'yes', 'on'].includes(enabled)) return false;

    const providerAllowlist = this.parseCsvEnv('LLM_PROVIDER_V2_PROVIDERS');
    const modelAllowlist = this.parseCsvEnv('LLM_PROVIDER_V2_MODELS');

    const isProviderMatched =
      providerAllowlist.length === 0 || providerAllowlist.includes('*') || providerAllowlist.includes(provider);
    const modelName = String(model.model || '').toLowerCase().trim();
    const isModelMatched =
      modelAllowlist.length === 0 || modelAllowlist.includes('*') || modelAllowlist.includes(modelName);

    return isProviderMatched && isModelMatched;
  }

  private parseCsvEnv(name: string): string[] {
    const raw = String(process.env[name] || '').trim();
    if (!raw) return [];
    return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  }

  private createGenericProvider(model: AIModel): BaseAIProvider {
    return new (class extends BaseAIProvider {
      async chat(messages: ChatMessage[], options?: any): Promise<string> {
        const envKey = `${model.provider.toUpperCase()}_API_KEY`;
        return `[${model.provider} - ${model.name}] API调用暂未实现。请确保已配置 ${envKey} 环境变量`;
      }
      async streamingChat(
        messages: ChatMessage[],
        onToken: (token: string) => void,
        options?: any,
      ): Promise<void> {
        onToken(`[${model.provider} - ${model.name}] 流式响应暂未实现`);
      }
    })(model);
  }
}