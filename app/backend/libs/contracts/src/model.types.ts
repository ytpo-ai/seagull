export interface AIModel {
  id: string;
  name: string;
  description?: string;
  availability?: string;
  deprecated?: boolean;
  /** 外部渠道（models.dev 供应商键），如 openai / anthropic / moonshotai / inco / adzuki 等 */
  provider: string;
  model: string;
  /** 模型系列（family），如 kimi/qwen/gpt/...，未命中归 other */
  family?: string;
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

/** Wire 协议（端到端透传：外部工具 → relay → proxy → 上游） */
export type WireProtocol = 'anthropic-messages' | 'openai-responses' | 'chat-completions';

/** 单个协议的上游端点 */
export interface ProviderEndpoint {
  baseUrl: string;
}

/** 渠道多协议端点映射：WireProtocol → 上游 baseUrl */
export type ProviderEndpoints = Partial<Record<WireProtocol, ProviderEndpoint>>;

/** ProviderType（出站 adapter 协议）→ 默认 WireProtocol（无对应者为 undefined，如 gemini 仅出站） */
export const PROVIDER_TYPE_TO_WIRE_PROTOCOL: Record<ProviderType, WireProtocol | undefined> = {
  'openai-compatible': 'chat-completions',
  anthropic: 'anthropic-messages',
  gemini: undefined,
};

/** 认证方式（初期只支持 api-key） */
export type AuthType = 'api-key';

/** 渠道状态 */
export type ProviderStatus = 'active' | 'disabled';

/** 上游提供商分类（官方厂商 vs 第三方转售/聚合） */
export type ProviderKind = 'official' | 'third-party';

/** 渠道（Provider）实体 */
export interface IProvider {
  id?: string;
  name: string;
  type: ProviderType;
  authType: AuthType;
  baseUrl: string;
  /** 多协议端点（REQ-0124）：优先于 type+baseUrl；缺省时由 type+baseUrl 派生 */
  endpoints?: ProviderEndpoints;
  apiKeyCiphertext: string;
  apiKeyHint: string;
  status: ProviderStatus;
  presetKey?: string;
  supportedModels: string[];
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * 解析渠道的有效端点映射：优先 `endpoints`，缺省时按 `type` 派生单一默认端点。
 * gemini 无对应 WireProtocol，派生结果为空（仅出站，走翻译）。
 */
export function resolveProviderEndpoints(
  provider: Pick<IProvider, 'type' | 'baseUrl' | 'endpoints'>,
): ProviderEndpoints {
  if (provider.endpoints && Object.keys(provider.endpoints).length > 0) return provider.endpoints;
  const wire = PROVIDER_TYPE_TO_WIRE_PROTOCOL[provider.type];
  const endpoints: ProviderEndpoints = {};
  if (wire !== undefined) endpoints[wire] = { baseUrl: provider.baseUrl };
  return endpoints;
}

/** 把一组 ProviderType（官方预设 formats）映射为 WireProtocol 端点（共享同一 baseUrl）。 */
export function endpointsFromProviderTypes(types: ProviderType[], baseUrl: string): ProviderEndpoints {
  const endpoints: ProviderEndpoints = {};
  for (const type of types) {
    const wire = PROVIDER_TYPE_TO_WIRE_PROTOCOL[type];
    if (wire !== undefined) endpoints[wire] = { baseUrl };
  }
  return endpoints;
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
  family?: string;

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
  /** 多协议端点（协议 → 各自 baseUrl）；缺失时按 formats + baseUrl 派生 */
  endpoints?: ProviderEndpoints;
  description?: string;
  icon?: string;
  /** models.dev 供应商键（用于从模型库解析当前非废弃模型） */
  provider?: string;
  /** 官方精选模型白名单（model 名）；模型库无数据时的回退 + 策展参考 */
  modelIds?: string[];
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
