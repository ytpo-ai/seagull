/**
 * Memory SPI（provider-agnostic）契约接口。
 *
 * M0 只落「接口 + 类型」，不实现 provider / router / resolver（实现留给 M1 的 Mem0 adapter、M2 的 native provider）。
 * 真相源方向按 D-031：外部 Mem0 为记忆「内容」真相源，Mongo `agent_memories` 为「编排元数据」真相源。
 * 本接口里的 `MemoryRecord` 是编排元数据视角（引用 ID + scope + 评价 + provenance + 审核态），不含内容。
 */

export type MemoryTier = 'core' | 'episodic' | 'semantic';
export type MemoryScopeType = 'self' | 'team' | 'org';
export type MemoryKind =
  | 'identity'
  | 'commitment'
  | 'decision'
  | 'fact'
  | 'preference'
  | 'lesson'
  | 'artifact'
  | 'meeting_minute';
export type MemoryStatus = 'candidate' | 'active' | 'superseded' | 'archived';

export type MemoryCapability =
  | 'keyword' // 关键词/结构化召回
  | 'vector' // 语义召回
  | 'graph' // 关系跳转
  | 'temporal' // 时间效度（validFrom/validTo）
  | 'extract' // 写入侧抽取
  | 'team' // 跨 agent 共享
  | 'audit'; // 变更审计

export const MEMORY_CAPABILITIES: ReadonlyArray<MemoryCapability> = [
  'keyword',
  'vector',
  'graph',
  'temporal',
  'extract',
  'team',
  'audit',
];

export const MEMORY_STATUSES: ReadonlyArray<MemoryStatus> = ['candidate', 'active', 'superseded', 'archived'];

export const MEMORY_SCOPE_TYPES: ReadonlyArray<MemoryScopeType> = ['self', 'team', 'org'];

export interface MemoryScope {
  type: MemoryScopeType;
  /** self → agentId；team → teamId/planId/projectId；org → 'default' */
  id: string;
}

/** 编排层元数据记录（不存内容，D-031） */
export interface MemoryRecord {
  id: string;
  /** 记忆归属者（self scope 的主键） */
  agentId: string;
  /** 外部记忆系统（Mem0）的稳定记忆 ID 引用；M0 可空，M1 填充 */
  memoryRefId?: string;
  scope: MemoryScope;
  tier: MemoryTier;
  kind: MemoryKind;
  /** 评价回流 */
  evaluation: {
    importance: number;
    outcomeScore: number;
    accessCount: number;
    lastAccessedAt?: string;
  };
  /** 溯源（护栏：provenance 必填） */
  provenance: {
    source: 'run' | 'meeting' | 'chat' | 'manual' | 'import';
    refId?: string;
    runId?: string;
    messageIds?: string[];
    provider?: string;
  };
  status: MemoryStatus;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MemoryRecallRequest {
  agentId: string;
  scopes: MemoryScope[];
  tiers: MemoryTier[];
  query: string;
  /** 拆好的检索词，避免把整段文本当 query（G1） */
  keywords: string[];
  topK: number;
  maxTokens: number;
  filters?: { kinds?: MemoryKind[]; validOnly?: boolean };
}

export interface MemoryHit {
  record: MemoryRecord;
  score: number;
  /** 契约约束：recall 必须返回可解释的 scoreDetail（Mem0 explain=True 教训） */
  scoreDetail?: { cosine?: number; keyword?: number; recency?: number; importance?: number; scope?: number };
  providerId: string;
  /**
   * 记忆内容（供注入层渲染）。D-031 只约束 Mongo 元数据不存内容，召回结果是瞬时的
   * 「引用 + 内容」视图，内容由 provider（Mem0）随 recall 返回，用于拼进 system 前缀。
   */
  content?: string;
}

export interface MemoryWriteRequest {
  records: Array<Omit<MemoryRecord, 'id' | 'createdAt' | 'updatedAt'>>;
  /**
   * 记忆内容（与 records 一一对应，index 对齐），写入外部内容真相源（Mem0）。
   * D-031：Mongo 编排元数据不存内容，内容只进外部 provider，因此内容单独透传、不进 MemoryRecord。
   */
  contents?: string[];
  /** 幂等键：runId/meetingId + attempt，防重复写入（openrig 教训：ready ≠ 已提交） */
  attemptId: string;
  mode: 'append' | 'supersede';
}

/**
 * MemoryProvider 契约约束（写进实现与单测）：
 * 1. `recall` 必须返回 `scoreDetail`，可解释。
 * 2. `capabilities` 在注册时校验：解析出某 tier 需要的能力而 provider 未声明 → 启动期 fail-fast（不静默降级）。
 * 3. `write` 必须接受 `attemptId` 并保证幂等。
 */
export interface MemoryProvider {
  readonly id: string; // 'native' | 'mem0' | 'memos' | 'graphiti' | 'hy'
  readonly capabilities: ReadonlyArray<MemoryCapability>;
  health(): Promise<{ ok: boolean; detail?: string }>;
  recall(req: MemoryRecallRequest): Promise<MemoryHit[]>;
  write?(req: MemoryWriteRequest): Promise<{ accepted: number; eventId?: string; memoryIds?: string[] }>;
  forget?(req: { agentId: string; recordIds?: string[]; scope?: MemoryScope }): Promise<void>;
  /** 重建派生索引（D1：外部 provider 必须可重建） */
  rebuild?(req: { agentId?: string; since?: string }): Promise<void>;
  /** 按引用 ID 拉取内容快照（B6 记忆随行打包）：逐条容错，失败单条标记不毁整包 */
  fetchContents?(memoryRefIds: string[]): Promise<Array<{ memoryRefId: string; content?: string; error?: string }>>;
}
