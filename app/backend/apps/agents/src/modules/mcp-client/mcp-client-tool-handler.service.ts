import { Injectable } from '@nestjs/common';
import { Tool } from '../../schemas/tool.schema';
import { McpClientService } from './mcp-client.service';

/**
 * 动态 MCP 工具执行 handler：由 `ToolExecutionDispatcherService` 在识别到
 * `implementation.type === 'mcp_client'` 的工具时调用，转发到外部 MCP server 的 `tools/call`。
 */
@Injectable()
export class McpClientToolHandler {
  constructor(private readonly mcpClientService: McpClientService) {}

  async callTool(tool: Tool, parameters: unknown, _agentId?: string): Promise<unknown> {
    const serverId = String(tool.config?.mcpServerId || '').trim();
    const toolName = String(tool.config?.mcpToolName || '').trim();
    if (!serverId || !toolName) {
      throw new Error(`MCP client tool missing server/tool binding: ${tool.id}`);
    }
    return this.mcpClientService.callToolByServerId(serverId, toolName, parameters);
  }
}
