/**
 * SDK 事件上报四类事件 schema（AGENT_CONNECTOR_PROTOCOL.MD §6.2，D-020）。
 * 通用结构：{ eventId, sessionId, type, timestamp, payload }（`ConnectorEvent` 见 contracts/agent-connector.interface.ts）。
 */

/** session.* 生命周期 */
export interface SessionEventPayload {
  agentId?: string;
  scenario?: string;
  connectorType?: string;
  outcome?: 'success' | 'failed' | 'cancelled';
  summary?: string;
}

/** llm.* 模型调用 */
export interface LlmUsageEventPayload {
  model?: string;
  providerId?: string;
  tokens?: {
    input?: number;
    output?: number;
    reasoning?: number;
    cacheRead?: number;
    cacheWrite?: number;
  };
  /** 成本（$）；缺失时按 model + tokens 计算 */
  cost?: number;
}

export interface LlmRoutedEventPayload {
  requestedModel?: string;
  routedModel?: string;
  reason?: string;
}

/** tool.* 工具调用 */
export interface ToolCallEventPayload {
  toolId?: string;
  toolName?: string;
  args?: Record<string, unknown>;
  stepId?: string;
  ok?: boolean;
  error?: string;
  outputSummary?: string;
}

/** step.* 步骤里程碑 */
export interface StepEventPayload {
  stepId?: string;
  title?: string;
  outcome?: 'success' | 'failed';
  score?: number;
  summary?: string;
}

export interface RunCompleteEventPayload {
  outcome?: 'success' | 'failed' | 'cancelled';
  score?: number;
  summary?: string;
  /** run 标识（用于评价/记忆关联；缺省回退 sessionId） */
  runId?: string;
}

/** 批量上报请求体 */
export interface IngestEventsBody {
  events: Array<{
    eventId: string;
    type: string;
    timestamp: string;
    payload?: Record<string, unknown>;
  }>;
}

export interface IngestResult {
  accepted: number;
  duplicates: number;
  rejected: number;
  eventIds: string[];
}

/**
 * 事件溯源（REQ-003）：经 Rock 转发时由 gateway 注入。
 * 直接外部工具（agent-key）路径无溯源，字段缺省。
 */
export interface ConnectorEventProvenance {
  employeeId?: string;
  connectorClientId?: string;
  relayed?: boolean;
}
