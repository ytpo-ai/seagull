import type { RoleTier } from '../../memory/memory-guardrail.service';

/**
 * Agent 接入协议（D-001/D-002/D-018）
 * 传输无关的 Connector SPI：内建 runtime 与外部 agent 工具走同一套接口。
 * - 内部 connector：`transport='in-process'`，进程内方法调用。
 * - 外部 connector：`transport='http'`，走 REST（/connectors/sessions 等，M3）。
 */

export type ConnectorTransport = 'http' | 'in-process';

export interface CreateSessionInput {
  /** 'opencode' | 'pi' | 'codex' | 'internal' | ... */
  connectorType: string;
  /** 绑定的 seagull agent（角色） */
  agentId: string;
  /** 'chat' | 'meeting' | 'plan' | 'inner-message' | ... */
  scenario: string;
  /** 客户端幂等键（B3）：防重复开会话导致额度/记忆错挂 */
  idempotencyKey?: string;
  /** 上下文注入启动配置（D-016）：覆盖场景默认 */
  startConfig?: {
    enabledLayers?: string[];
    disabledLayers?: string[];
  };
  /** 可选：显式指定渠道/模型 */
  model?: { providerId: string; modelId: string };
}

export interface SessionInfo {
  sessionId: string;
  agentId: string;
  connectorType: string;
  scenario: string;
  /** 本次实际启用的上下文层（已按启动配置 + 场景默认解析） */
  contextLayers: string[];
}

export interface RoleContext {
  agentId: string;
  roleCode: string;
  tier: RoleTier;
  /** 身份内核（D-014 分级） */
  identity: string;
  /** 记忆注入块（按 D-015 scope 过滤） */
  memory: string;
  /** 本次启用层 */
  contextLayers: string[];
  /** 渠道 + 模型（含职级→档位路由结果） */
  model: { providerId: string; modelId: string };
  /** 继承的 skill */
  skills: string[];
}

export interface ExecutionInput {
  sessionId: string;
  task: string;
  [key: string]: unknown;
}

export interface ExecutionResult {
  sessionId: string;
  status: 'success' | 'failed' | 'cancelled';
  [key: string]: unknown;
}

export interface ConnectorEvent {
  /** 幂等键（M3 落地 HTTP 上报时强制） */
  eventId: string;
  sessionId: string;
  type: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface AgentConnector {
  readonly id: string;
  readonly transport: ConnectorTransport;

  /** ① 创建会话：外部工具以某 agent 角色启动 */
  createSession(input: CreateSessionInput): Promise<SessionInfo>;

  /** ② 拉取角色上下文（身份内核 + 记忆 + 注入层） */
  getContext(sessionId: string): Promise<RoleContext>;

  /** 启动执行（内部 connector 直接跑；外部 connector 由工具侧自行驱动） */
  startExecution?(input: ExecutionInput): Promise<ExecutionResult>;

  /** 订阅事件流（内部 connector 用；外部走 HTTP 事件上报） */
  subscribeEvents?(sessionId: string, onEvent: (e: ConnectorEvent) => void): Promise<void>;

  /** ⑤ 结束会话 */
  completeSession(sessionId: string): Promise<void>;
}
