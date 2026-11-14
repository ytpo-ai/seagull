/**
 * OpenAI-compatible `/v1/chat/completions` 请求/响应类型（外部 agent 零改造接入）。
 */

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | Array<{ type: string; [key: string]: unknown }>;
  name?: string;
}

export interface ChatCompletionRequest {
  model?: string;
  messages: ChatCompletionMessage[];
  stream?: boolean;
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
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface ChatCompletionResponse {
  id: string;
  object: 'chat.completion';
  created: number;
  model: string;
  choices: ChatCompletionChoice[];
  usage?: ChatCompletionUsage;
}

export interface ChatCompletionChunk {
  id: string;
  object: 'chat.completion.chunk';
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: { role?: 'assistant'; content?: string };
    finish_reason: string | null;
  }>;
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
}
