import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Agent, AgentSchema } from '../../schemas/agent.schema';
import { AgentApiKeyModule } from '../agent-api-keys/agent-api-key.module';
import { ConnectorsModule } from '../connectors/connectors.module';
import { ToolModule } from '../tools/tool.module';
import { McpController } from './mcp.controller';
import { McpBotController } from './mcp-bot.controller';
import { McpKeyController } from './mcp-key.controller';
import { McpKeyService } from './mcp-key.service';
import { McpService } from './mcp.service';

/**
 * Seagull MCP 能力模块（REQ-0174/0175）：对外 MCP 端点 + bot key 供应端点。
 */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Agent.name, schema: AgentSchema }]),
    AgentApiKeyModule,
    ToolModule,
    ConnectorsModule,
  ],
  controllers: [McpController, McpBotController, McpKeyController],
  providers: [McpService, McpKeyService],
  exports: [McpService],
})
export class McpModule {}
