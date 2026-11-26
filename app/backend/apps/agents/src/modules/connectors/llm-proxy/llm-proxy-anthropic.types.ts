/**
 * Anthropic Messages API（`/v1/messages`）请求/响应类型（REQ-0126）。
 *
 * 外部工具（Pi / Claude Code / DSH 默认）以 Anthropic Messages 格式接入；
 * 经 `anthropicToChatRequest` 翻译到内部 chat 流水线，出站再翻译回 Anthropic。
 */

/** Anthropic 文本块。 */
export interface AnthropicTextBlock {
  type: 'text';
  text: string;
}

/** Anthropic 工具使用块（assistant 输出）。 */
export interface AnthropicToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: unknown;
}

/** Anthropic 工具结果块（user 回填）。 */
export interface AnthropicToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string | Array<{ type: string; [key: string]: unknown }>;
}

export type AnthropicContentBlock =
  | AnthropicTextBlock
  | AnthropicToolUseBlock
  | AnthropicToolResultBlock
  | { type: string; [key: string]: unknown };

/** Anthropic 消息（content 通常为块数组，兼容纯文本字符串）。 */
export interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: AnthropicContentBlock[] | string;
}

/** Anthropic 工具声明（`input_schema` 为 JSON Schema）。 */
export interface AnthropicTool {
  name: string;
  description?: string;
  input_schema?: Record<string, unknown>;
}

/** Anthropic Messages 请求体（实际字段子集 + 透传容错）。 */
export interface AnthropicRequest {
  model?: string;
  messages: AnthropicMessage[];
  /** 顶层 system：字符串或文本块数组。 */
  system?: string | Array<{ type: 'text'; text: string }>;
  /** 会话归并主键：Rock 中继透传 DSH sessionId；直连缺省时 Seagull 侧生成。 */
  sessionId?: string;
  stream?: boolean;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop_sequences?: string[];
  tools?: AnthropicTool[];
  tool_choice?: unknown;
  [key: string]: unknown;
}

/** Anthropic usage（含 cache tokens）。 */
export interface AnthropicUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

/** Anthropic 非流式响应。 */
export interface AnthropicResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  model: string;
  content: AnthropicContentBlock[];
  stop_reason: string | null;
  stop_sequence?: string | null;
  usage?: AnthropicUsage;
}

/** Anthropic 流式 SSE 事件（宽松结构）。 */
export interface AnthropicStreamEvent {
  type: string;
  [key: string]: unknown;
}
