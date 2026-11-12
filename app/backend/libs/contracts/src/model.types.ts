export interface AIModel {
  id: string;
  name: string;
  description?: string;
  availability?: string;
  deprecated?: boolean;
  provider:
    | 'openai'
    | 'anthropic'
    | 'google'
    | 'local'
    | 'deepseek'
    | 'mistral'
    | 'alibaba'
    | 'moonshotai'
    | 'xai'
    | 'minimax'
    | 'zhipuai';
  model: string;
  maxTokens: number;
  temperature?: number;
  topP?: number;
  cost?: {
    input?: number;
    output?: number;
    cache_read?: number;
    cache_write?: number;
    reasoning?: number;
  };
  reasoning?: {
    enabled: boolean;
    effort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
    verbosity?: 'low' | 'medium' | 'high';
  };
}

// ============================================================
// Model Channel Architecture — Provider types (REQ-001)
// ============================================================

/** 渠道协议类型（决定使用哪个 Adapter） */
export type ProviderType = 'openai-compatible' | 'anthropic' | 'gemini';

/** 认证方式（初期只支持 api-key） */
export type AuthType = 'api-key';

/** 渠道状态 */
export type ProviderStatus = 'active' | 'disabled';

/** 渠道（Provider）实体 */
export interface IProvider {
  id?: string;
  name: string;
  type: ProviderType;
  authType: AuthType;
  baseUrl: string;
  apiKeyCiphertext: string;
  apiKeyHint: string;
  status: ProviderStatus;
  presetKey?: string;
  supportedModels: string[];
  createdAt?: Date;
  updatedAt?: Date;
}

/** 模型能力标签 */
export type ModelCapability = 'chat' | 'code' | 'reasoning' | 'vision' | 'tool_use' | 'image_gen';

/** 模型状态 */
export type ModelStatus = 'active' | 'disabled';

/** 演进后的 Model Registry 实体 */
export interface IModelRegistry {
  id: string;
  name: string;
  description?: string;
  availability?: string;
  deprecated?: boolean;
  provider: string;
  model: string;

  // 新增字段（REQ-001）
  category?: string;
  capabilities?: ModelCapability[];
  contextLength?: number;
  maxOutputLength?: number;
  status: ModelStatus;

  maxTokens?: number;
  temperature?: number;
  topP?: number;
  cost?: {
    input?: number;
    output?: number;
    cache_read?: number;
    cache_write?: number;
    reasoning?: number;
  };
  reasoning?: {
    enabled: boolean;
    effort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
    verbosity?: 'low' | 'medium' | 'high';
  };
  createdAt?: Date;
  updatedAt?: Date;
}

/** 官方预设模型定义（不含 API Key） */
export interface OfficialPreset {
  key: string;
  label: string;
  category: string;
  formats: ProviderType[];
  baseUrl: string;
  description?: string;
  icon?: string;
  models: PresetModel[];
}

export interface PresetModel {
  id: string;
  name: string;
  model: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  capabilities?: ModelCapability[];
  contextLength?: number;
  maxOutputLength?: number;
  cost?: {
    input?: number;
    output?: number;
    cache_read?: number;
    cache_write?: number;
    reasoning?: number;
  };
  reasoning?: {
    enabled: boolean;
    effort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
    verbosity?: 'low' | 'medium' | 'high';
  };
}

// --- Multimodal content part types ---

export interface TextContentPart {
  type: 'text';
  text: string;
}

export interface ImageContentPart {
  type: 'image_url';
  imageUrl: { url: string; detail?: 'auto' | 'low' | 'high' };
}

export type ContentPart = TextContentPart | ImageContentPart;

// --- ChatMessage ---

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string | ContentPart[];
  timestamp: Date;
  metadata?: any;
}
