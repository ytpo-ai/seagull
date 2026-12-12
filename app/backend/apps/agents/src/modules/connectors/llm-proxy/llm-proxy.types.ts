/**
 * OpenAI-compatible `/v1/chat/completions` 请求/响应类型（外部 agent 零改造接入）。
 */

export interface ChatCompletionToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ChatCompletionTool {
  type: 'function';
  function: { name: string; description?: string; parameters?: Record<string, unknown> };
}

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | Array<{ type: string; [key: string]: unknown }> | null;
  name?: string;
  /** tool 角色的关联 tool_call id。 */
  tool_call_id?: string;
  /** assistant 角色的工具调用。 */
  tool_calls?: ChatCompletionToolCall[];
  /** DeepSeek thinking mode 回填：assistant 上一轮思考内容（可为 null）。 */
  reasoning_content?: string | null;
}

export interface ChatCompletionRequest {
  model?: string;
  messages: ChatCompletionMessage[];
  /** 会话归并主键：Rock 中继透传 DSH sessionId；直连缺省时 Seagull 侧生成。 */
  sessionId?: string;
  stream?: boolean;
  tools?: ChatCompletionTool[];
  tool_choice?: 'auto' | 'none' | string;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop?: string[];
  [key: string]: unknown;
}

export interface ChatCompletionChoice {
  index: number;
  message: { role: 'assistant'; content: string };
  finish_reason: string | null;
}

export interface ChatCompletionUsage {
  /** 聚合 prompt token（含缓存命中）。 */
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  /** prompt 明细：缓存命中数为 prompt_tokens 的子集。 */
  prompt_tokens_details?: { cached_tokens?: number };
}

export interface ChatCompletionResponse {
  id: string;
  object: 'chat.completion';
  created: number;
  model: string;
  choices: ChatCompletionChoice[];
  usage?: ChatCompletionUsage;
}

export interface ChatCompletionToolCallDelta {
  index?: number;
  id?: string;
  type?: 'function';
  function?: { name?: string; arguments?: string };
}

export interface ChatCompletionChunk {
  id: string;
  object: 'chat.completion.chunk';
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: { role?: 'assistant'; content?: string; tool_calls?: ChatCompletionToolCallDelta[] };
    finish_reason: string | null;
  }>;
  /** 收尾帧携带的一次调用总量（OpenAI stream_options.include_usage 语义）。 */
  usage?: ChatCompletionUsage;
}

/**
 * Rock 中转溯源（D-034）：外部工具经 Rock 转发 LLM 调用时携带。
 * 对应 Rock `rock-llm-relay` 注入的 `x-seagull-*` header。
 */
export interface ConnectorProvenance {
  /** 认领的 agent bot（Rock 从 base_url 路径解析）。 */
  agentBotId?: string;
  /** 认领员工（Rock 查 seat_claims 得到）。 */
  employeeId?: string;
  /** Rock 实例身份。 */
  connectorClientId?: string;
  /** 是否经 Rock 转发（`relayed=true`）。 */
  relayed?: boolean;
  /** Rock LLM 来源：`llm-adapter`（cloud-llm-adapter 委派器直连）| `llm-relay`（rock-llm-relay 外部执行器中继）。 */
  relaySource?: 'llm-adapter' | 'llm-relay';
  /** DSH 会话 id（`x-rock-session-id` header）。 */
  rockSessionId?: string;
  /** 外部工具会话 id（`x-session-id` / `x-conversation-id` header）。 */
  toolSessionId?: string;
}
