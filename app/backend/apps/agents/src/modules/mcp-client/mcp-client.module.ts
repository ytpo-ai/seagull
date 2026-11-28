import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { McpClientServer, McpClientServerSchema } from '../../schemas/mcp-client-server.schema';
import { Tool, ToolSchema } from '../../schemas/tool.schema';
import { McpClientController } from './mcp-client.controller';
import { McpClientService } from './mcp-client.service';
import { McpClientToolHandler } from './mcp-client-tool-handler.service';

/**
 * MCP Client 能力模块（REQ-0180）：接入外部 MCP server，动态工具发现/注册/执行。
 * 独立于 `modules/mcp/`（那是 Seagull 作为 MCP server 对外暴露，PLAN-0277）。
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: McpClientServer.name, schema: McpClientServerSchema },
      { name: Tool.name, schema: ToolSchema },
    ]),
  ],
  controllers: [McpClientController],
  providers: [McpClientService, McpClientToolHandler],
  exports: [McpClientService, McpClientToolHandler],
})
export class McpClientModule {}
