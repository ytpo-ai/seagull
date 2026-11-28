import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { McpClientService, McpClientServerInput } from './mcp-client.service';

/**
 * MCP Client 侧管理端点（REQ-0180）：外部 MCP server 配置 CRUD + 连接测试 + 工具发现。
 * 走网关 `/api/v1/mcp-client/**`，鉴权由网关统一承担（与 `/api/tools` 管理端点一致）。
 */
@Controller('v1/mcp-client')
export class McpClientController {
  constructor(private readonly mcpClientService: McpClientService) {}

  @Get('servers')
  listServers() {
    return this.mcpClientService.listServers();
  }

  @Get('servers/:id')
  getServer(@Param('id') id: string) {
    return this.mcpClientService.getServer(id);
  }

  @Post('servers')
  createServer(@Body() input: McpClientServerInput) {
    return this.mcpClientService.createServer(input);
  }

  @Put('servers/:id')
  updateServer(@Param('id') id: string, @Body() input: McpClientServerInput) {
    return this.mcpClientService.updateServer(id, input);
  }

  @Delete('servers/:id')
  deleteServer(@Param('id') id: string) {
    return this.mcpClientService.deleteServer(id);
  }

  @Post('servers/:id/test')
  testConnection(@Param('id') id: string) {
    return this.mcpClientService.testConnection(id);
  }

  @Post('servers/:id/discover')
  discover(@Param('id') id: string) {
    return this.mcpClientService.discover(id);
  }

  @Get('servers/:id/tools')
  listDiscoveredTools(@Param('id') id: string) {
    return this.mcpClientService.listDiscoveredTools(id);
  }
}
