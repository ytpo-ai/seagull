/**
 * Seagull MCP 端点（REQ-0174）契约类型：鉴权上下文 + JSON-RPC 结果结构 + 协议级错误。
 */
import { ToolExecutionContext } from '../tools/tool-execution-context.type';

/** 鉴权后的 MCP 请求上下文（bot key 直连 / relay 转发 / connector 直连三条路径）。 */
export type McpAuthContext =
  | { mode: 'agent-api-key'; agentId: string; keyId: string }
  | { mode: 'relayed'; agentId: string; employeeId: string; connectorClientId: string }
  | { mode: 'connector-bot'; agentId: string; employeeId: string; connectorClientId: string };

/** MCP 工具条目（`tools/list` 返回）。 */
export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/** MCP `tools/call` 结果。 */
export interface CallToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError: boolean;
}

/** JSON-RPC 协议级错误（与工具级失败 `isError` 区分）。 */
export class McpRpcError extends Error {
  constructor(
    public readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'McpRpcError';
  }
}

/** `tools/call` 执行时的鉴权上下文投影，供 `executeTool` 复用。 */
export type McpExecutionAuth = NonNullable<ToolExecutionContext['auth']>;
