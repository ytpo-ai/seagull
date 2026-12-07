/**
 * OpenAI-compatible `/v1/responses` 请求/响应类型（Responses API 子集）。
 *
 * Codex 0.153.4 只会说 Responses API（`/responses`），故本类型覆盖其实际下发的字段；
 * Responses 专属字段（store/include/prompt_cache_key/client_metadata 等）在翻译层忽略。
 */

/** Responses 输入项中的文本 part。 */
export interface ResponsesTextPart {
  type: 'input_text' | 'output_text' | 'text';
  text: string;
}

/** Responses 输入消息项。 */
export interface ResponsesInputMessage {
  type: 'message';
  id?: string;
  role: 'developer' | 'system' | 'user' | 'assistant';
  content: Array<ResponsesTextPart | { type: string; [key: string]: unknown }>;
}

/** Responses 工具调用输入项（codex 上一轮请求工具后的回填）。 */
export interface ResponsesFunctionCall {
  type: 'function_call';
  id?: string;
  call_id: string;
  name: string;
  arguments: string;
}

/** Responses 工具结果输入项。 */
export interface ResponsesFunctionCallOutput {
  type: 'function_call_output';
  call_id: string;
  /** 工具结果：纯字符串或 content parts（如 `[{ type: 'input_text', text }]`）。 */
  output: string | Array<{ type: string; [key: string]: unknown }>;
}

export type ResponsesInputItem =
  | ResponsesInputMessage
  | ResponsesFunctionCall
  | ResponsesFunctionCallOutput
  | { type: string; [key: string]: unknown };

/** Responses 工具声明（codex 会发 function / namespace / web_search 等类型）。 */
export interface ResponsesTool {
  type: string;
  name?: string;
  description?: string;
  parameters?: Record<string, unknown>;
  strict?: boolean;
  /** namespace 类型的子工具。 */
  tools?: ResponsesTool[];
  [key: string]: unknown;
}

/** Responses 请求体（Codex 实际字段的子集 + 透传容错）。 */
export interface ResponsesRequest {
  model?: string;
  instructions?: string;
  input: Array<ResponsesInputItem | string>;
  /** 会话归并主键：Rock 中继透传 DSH sessionId；直连缺省时 Seagull 侧生成。 */
  sessionId?: string;
  stream?: boolean;
  max_output_tokens?: number;
  temperature?: number;
  top_p?: number;
  tools?: ResponsesTool[];
  tool_choice?: string | Record<string, unknown>;
  [key: string]: unknown;
}

/** Responses 输出消息项。 */
export interface ResponsesOutputMessage {
  type: 'message';
  id?: string;
  status: 'in_progress' | 'completed';
  role: 'assistant';
  content: Array<{ type: 'output_text'; text: string; annotations?: unknown[] }>;
}

/** Responses 工具调用输出项。 */
export interface ResponsesOutputFunctionCall {
  type: 'function_call';
  id: string;
  status: 'in_progress' | 'completed';
  call_id: string;
  name: string;
  arguments: string;
}

export type ResponsesOutputItem = ResponsesOutputMessage | ResponsesOutputFunctionCall;

/** Responses usage（OpenAI Responses 口径）。 */
export interface ResponsesUsage {
  /** 聚合 input token（含缓存命中）。 */
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  /** input 明细：缓存命中数为 input_tokens 的子集。 */
  input_tokens_details?: { cached_tokens?: number };
}

/** Responses 非流式响应。 */
export interface ResponsesResponse {
  id: string;
  object: 'response';
  created_at: number;
  model: string;
  output: ResponsesOutputItem[];
  usage?: ResponsesUsage;
}

/** Responses 流式 SSE 事件（宽松结构）。 */
export interface ResponsesStreamEvent {
  type: string;
  [key: string]: unknown;
}
