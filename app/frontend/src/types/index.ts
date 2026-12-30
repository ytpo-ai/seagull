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
    effort?: 'low' | 'medium' | 'high' | 'xhigh';
    verbosity?: 'low' | 'medium' | 'high';
  };
  providerId?: string; // 渠道 ID（ObjectId reference to Provider），新架构字段
}

// ===== 渠道（Provider）相关类型 =====

export type ProviderType = 'openai-compatible' | 'anthropic' | 'gemini';
export type ProviderStatus = 'active' | 'disabled';
export type AuthType = 'api-key';
/** Wire 协议（端到端透传：外部工具 → relay → proxy → 上游）。 */
export type WireProtocol = 'anthropic-messages' | 'openai-responses' | 'chat-completions';

/** 上游提供商分类（官方厂商 vs 第三方转售/聚合）。 */
export type ProviderKind = 'official' | 'third-party';

/** 模型系列（family）。 */
export interface ModelFamily {
  id: string;
  name: string;
  officialProvider?: string;
}

/** 外部渠道（models.dev provider）筛选项。 */
export interface ModelProviderOption {
  provider: string;
  name?: string;
  type: ProviderKind;
  count: number;
}

export interface Provider {
  id: string;
  name: string;
  type: ProviderType;
  authType: AuthType;
  baseUrl: string;
  /** 多协议端点映射：WireProtocol → 上游 baseUrl（REQ-0124）。 */
  endpoints?: Record<string, { baseUrl: string }>;
  apiKeyHint: string; // 脱敏显示，如 "sk-***xxxx"
  status: ProviderStatus;
  presetKey?: string;
  supportedModels: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface OfficialPreset {
  key: string;
  label: string;
  category: string;
  formats: ProviderType[];
  baseUrl: string;
  /** 多协议端点（协议 → 各自 baseUrl） */
  endpoints?: Record<string, { baseUrl: string }>;
  description?: string;
  icon?: string;
  /** models.dev 供应商键（用于解析当前非废弃模型） */
  provider?: string;
  /** 官方精选模型白名单（model 名） */
  modelIds?: string[];
  modelCount: number;
  models: Array<{
    id: string;
    name: string;
    capabilities?: string[];
  }>;
}

export interface TestProviderResult {
  success: boolean;
  message?: string;
  providerId?: string;
  modelId?: string;
  latencyMs?: number;
  tokens?: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  metadata?: any;
}

export type AgentTier = 'core_kernel' | 'manager' | 'executor' | 'intern';

export interface PromptTemplateRef {
  scene: string;
  role: string;
}

export interface Agent {
  id: string;
  name: string;
  /** bot 工号（如 B0004）：稳定身份键 */
  no?: string;
  roleId: string;
  tier?: AgentTier;
  model: AIModel;
  config?: Record<string, unknown>;
  capabilities: string[];
  systemPrompt?: string;
  promptTemplateRef?: PromptTemplateRef;
  isActive: boolean;
  lifecycleStatus?: 'active' | 'superseded' | 'archived';
  /** 内置 seed Bot 标记（base team 平台默认 Bot，不可删除，REQ-0199） */
  seed?: boolean;
  /** 是否可认领（REQ-0279）：false 时禁止认领，仅管理页管理员可编辑 */
  claimable?: boolean;
  /** 创建者员工 id（REQ-0279） */
  createdBy?: string;
  tools: string[]; // 可使用的工具ID列表
  skills?: string[]; // 已启用技能ID列表（绑定池）
  defaultActiveSkillIds?: string[]; // 默认激活技能ID子集（⊆ skills，常驻注入全文）
  personality: {
    workEthic: number; // 工作伦理 0-100
    creativity: number; // 创造力 0-100
    leadership: number; // 领导力 0-100
    teamwork: number; // 团队协作 0-100
  };
  learningAbility: number; // 学习能力 0-100
  salary?: number;
  performanceScore?: number;
  apiKeyId?: string; // 关联的API密钥ID
  projectId?: string; // 所属孵化项目ID，为空表示全局 Agent
  projectRole?: 'manager' | 'member'; // 项目内角色（管理/非管理）
  position?: string; // 岗位（专属助理继承维度）
  assistantTemplatePosition?: string; // 岗位助理模版：岗位 code（仅专属助理角色，scope=position 时有效）
  assistantTemplateScope?: 'global' | 'position'; // 助理模版范围：global=全局唯一 / position=岗位模版
  createdAt: Date;
  updatedAt: Date;
}

export interface Team {
  id: string;
  name: string;
  description: string;
  agents: Agent[];
  settings: TeamSettings;
  createdAt: Date;
  updatedAt: Date;
}

export interface TeamSettings {
  collaborationMode: 'pipeline' | 'parallel' | 'hierarchical';
  maxConcurrentAgents: number;
  votingEnabled: boolean;
  consensusThreshold: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  type: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  assignedAgents: string[];
  teamId: string;
  messages: ChatMessage[];
  result?: any;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
}

// ===== 新增组织架构相关类型 =====

export interface Tool {
  id: string;
  toolId?: string;
  legacyToolId?: string;
  provider?: string;
  namespace?: string;
  toolkitId?: string;
  resource?: string;
  action?: string;
  capabilitySet?: string[];
  status?: 'active' | 'hidden' | 'deprecated';
  name: string;
  description: string;
  prompt?: string;
  type: 'code_execution' | 'web_search' | 'file_operation' | 'data_analysis' | 'video_editing' | 'api_call' | 'custom';
  category: string;
  enabled: boolean;
  config?: any;
  debugInput?: any;
  /** 全员 bot 默认内置：勾选后所有 bot 无需单独分配即可调用（运行时动态生效）。 */
  builtinForAllBots?: boolean;
  requiredPermissions: Permission[];
  tokenCost?: number;
  executionTime?: number;
}

export interface Permission {
  id: string;
  name: string;
  description: string;
  level: 'basic' | 'intermediate' | 'advanced' | 'admin';
}

export interface Skill {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  tags: string[];
  /** 激活标签（独立于 tags）：`{level}:{label}:{rule}`，运行时按上下文逐层匹配决定是否注入正文。 */
  activationTags?: string[];
  projectId?: string;
  status: 'active' | 'experimental' | 'deprecated' | 'disabled' | 'candidate';
  metadata?: Record<string, any>;
  content?: string;
  promptTemplateRef?: PromptTemplateRef;
  provenance?: {
    type: 'manual' | 'hr-synthesis' | 'docs-sync' | 'file' | 'url' | 'prompt';
    source?: string;
    refRunIds?: string[];
    sourceHash?: string;
  };
  contentType?: string;
  contentHash?: string;
  contentSize?: number;
  contentUpdatedAt?: string;
  metadataUpdatedAt?: string;
  /** 全员 bot 默认内置（创建 bot / seed 导入自动绑定并默认激活）。 */
  builtinForAllBots?: boolean;
  /** 部署到执行 Agent（Rock 部署时安装到执行器 skill 目录）。 */
  deployToExecutor?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AgentMemo {
  id: string;
  agentId: string;
  category: string;
  title: string;
  slug: string;
  content: string;
  version?: number;
  memoKind?: 'identity' | 'todo' | 'topic' | 'history' | 'draft' | 'custom' | 'evaluation' | 'achievement' | 'criticism';
  memoType?: 'knowledge' | 'standard';
  payload?: Record<string, any>;
  topic?: string;
  todoStatus?: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  tags: string[];
  contextKeywords: string[];
  source?: string;
  taskId?: string;
  accessCount?: number;
  lastAccessedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AgentRole {
  id: string;
  title: string;
  description: string;
  department: string;
  level: 'junior' | 'senior' | 'lead' | 'manager' | 'executive';
  requiredTools: string[];
  requiredCapabilities: string[];
  maxEmployees?: number;
  salaryRange: {
    min: number;
    max: number;
  };
  stockOptions?: number;
  tier?: AgentTier;
}

export interface AgentEmployee {
  id: string;
  agentId: string;
  roleId: string;
  joinDate: Date;
  status: 'active' | 'probation' | 'terminated';
  performance: PerformanceRecord[];
  salary: number;
  stockOptions: number;
  totalShares: number;
  lastEvaluationDate?: Date;
  terminationReason?: string;
}

export interface PerformanceRecord {
  id: string;
  evaluationDate: Date;
  kpis: {
    taskCompletionRate: number;
    codeQuality: number;
    collaboration: number;
    innovation: number;
    efficiency: number;
  };
  tokenConsumption: {
    total: number;
    cost: number;
  };
  completedTasks: number;
  earnings: number;
  notes: string;
  evaluator: string;
}

// ===== 项目管理相关类型 =====

export interface Project {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  localDirectory?: string;
  adminIds: string[];
  memberIds: string[];
  isActive: boolean;
  botCount?: number;
  externalLink?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectApiKey {
  id: string;
  projectId: string;
  name: string;
  keyPrefix: string;
  agentIds: string[];
  isActive: boolean;
  lastUsedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateProjectDto {
  name: string;
  slug?: string;
  description?: string;
  localDirectory?: string;
  adminIds?: string[];
  memberIds?: string[];
  externalLink?: string;
}

export interface UpdateProjectDto {
  name?: string;
  slug?: string;
  description?: string;
  localDirectory?: string;
  adminIds?: string[];
  memberIds?: string[];
  isActive?: boolean;
  externalLink?: string;
}

export interface CreateApiKeyDto {
  name: string;
  agentIds?: string[];
}

export interface CreateApiKeyResponse {
  apiKey: ProjectApiKey;
  rawKey: string;
}

export interface ToolExecution {
  id: string;
  legacyToolId?: string;
  requestedToolId?: string;
  resolvedToolId?: string;
  traceId?: string;
  toolId: string;
  agentId: string;
  taskId?: string;
  parameters: any;
  result?: any;
  status: 'pending' | 'executing' | 'completed' | 'failed';
  tokenCost: number;
  executionTime: number;
  error?: string;
  timestamp: Date;
}
