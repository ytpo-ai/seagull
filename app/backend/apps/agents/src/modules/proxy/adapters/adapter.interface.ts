import { ProviderType, WireProtocol } from '@libs/contracts';

/** 标准化 function call（始终使用 OpenAI 格式作为内部标准）。 */
export interface StandardToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

/** 标准化工具声明（透传上游）。 */
export interface StandardTool {
  type: 'function';
  function: { name: string; description?: string; parameters?: Record<string, unknown> };
}

/** 标准化对话消息（支持 tool 角色与 assistant tool_calls）。 */
export interface StandardChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content:
    | string
    | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } }>
    | null;
  name?: string;
  /** tool 角色的关联 tool_call id。 */
  tool_call_id?: string;
  /** assistant 角色的工具调用。 */
  tool_calls?: StandardToolCall[];
}

/**
 * 标准化请求体（始终使用 OpenAI 格式作为内部标准）
 */
export interface StandardRequestBody {
  model: string;
  messages: StandardChatMessage[];
  stream?: boolean;
  tools?: StandardTool[];
  tool_choice?: 'auto' | 'none' | string;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop?: string[];
  response_format?: { type: 'json_object' | 'text' };
  [key: string]: unknown;
}

/**
 * 适配器构建的最终 HTTP 请求
 */
export interface AdapterRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/**
 * 适配器的构建输入
 */
export interface BuildRequestInput {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  body: StandardRequestBody;
  stream: boolean;
}

/**
 * SSE 流式事件
 */
export interface SSEChunk {
  type: 'data' | 'error' | 'done';
  data?: string;
}

/**
 * 标准化对话响应
 */
export interface ChatResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: 'assistant';
      content: string | null;
      tool_calls?: StandardToolCall[];
    };
    finish_reason: 'stop' | 'length' | 'tool_calls' | 'content_filter' | null;
  }>;
  usage?: {
    /** 聚合 prompt token（含缓存命中与缓存写入）。 */
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    /** 其中命中 prefix cache 的 token 数（prompt_tokens 的子集）。 */
    cached_tokens?: number;
    /** 其中写入缓存的 token 数（prompt_tokens 的子集，仅 Anthropic 协议上报）。 */
    cache_creation_tokens?: number;
  };
}

/**
 * 上游适配器接口
 * 所有协议适配器需实现此接口
 */
export interface UpstreamAdapter {
  /** 协议类型（渠道协议 ProviderType，或出站 wire 协议 WireProtocol） */
  readonly type: ProviderType | WireProtocol;

  /**
   * 构建上游 HTTP 请求
   * @param input 构建请求所需参数
   * @returns 可直接发送的 HTTP 请求对象
   */
  buildRequest(input: BuildRequestInput): AdapterRequest;

  /**
   * 解析上游响应文本，标准化为 ChatResponse
   * @param text 上游返回的原始响应文本
   * @param modelId 模型 ID
   * @returns 标准化后的对话响应
   */
  parseResponse(text: string, modelId: string): ChatResponse;

  /**
   * 创建流式转换器
   * 将上游 SSE 流转换为 OpenAI 格式的 SSE 流
   */
  createStreamTransformer(): StreamTransformer;
}

/**
 * 流式转换器
 * transform() 接收上游 SSE 文本行，返回转换后的 SSE 文本行
 * done() 返回终止标记
 */
export interface StreamTransformer {
  /**
   * 转换一个 SSE chunk
   * @param line 上游原始 SSE 行（不含 "\n"）
   * @returns 转换后的 SSE 行，或 null 表示跳过此行
   */
  transform(line: string): string | null;
}
