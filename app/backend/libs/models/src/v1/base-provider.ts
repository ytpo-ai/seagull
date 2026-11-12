import { AIModel, ChatMessage, extractTextContent } from '@libs/contracts';

export interface ProviderUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
  cacheWriteTokens?: number;
}

export interface ProviderChatResult {
  response: string;
  usage?: ProviderUsage;
  finishReason?: string;
  cost?: number;
}

export interface LLMCallOptions {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  responseFormat?: { type: 'json_object' | 'text' };
}

/**
 * @deprecated 自模型渠道化改造（REQ-001～006）后，V1 Provider 不再推荐使用。
 * 新代码请使用渠道驱动架构：ProvidersService + ProxyService。
 * 如确认新代理层稳定，可于下个迭代删除 V1 Provider。
 */
export abstract class BaseAIProvider {
  protected model: AIModel;
  protected apiKey?: string;

  constructor(model: AIModel, apiKey?: string) {
    this.model = model;
    this.apiKey = apiKey;
  }

  abstract chat(messages: ChatMessage[], options?: LLMCallOptions): Promise<string>;
  abstract streamingChat(messages: ChatMessage[], onToken: (token: string) => void, options?: LLMCallOptions): Promise<void>;

  async chatWithMeta(messages: ChatMessage[], options?: LLMCallOptions): Promise<ProviderChatResult> {
    const response = await this.chat(messages, options);
    return { response };
  }

  protected formatMessages(messages: ChatMessage[]): any[] {
    return messages.map((msg) => ({
      role: msg.role,
      content: typeof msg.content === 'string' ? msg.content : extractTextContent(msg.content),
    }));
  }

  get modelInfo(): AIModel {
    return this.model;
  }
}
