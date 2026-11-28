import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AgentModule } from './modules/agents/agent.module';
import { ModelModule } from './modules/models/model.module';
import { ApiKeysModule } from '../../../src/modules/api-keys/api-keys.module';
import appConfig from '../../../src/config/app.config';
import databaseConfig from '../../../src/config/database.config';
import aiConfig from '../../../src/config/ai.config';
import jwtConfig from '../../../src/config/jwt.config';
import memoryConfig from '../../../src/config/memory.config';
import { InfraModule } from '@libs/infra';
import { InternalContextMiddleware } from './security/internal-context.middleware';
import { AgentStreamController } from './controllers/stream.controller';
import { HealthController } from './controllers/health.controller';
import { SkillModule } from './modules/skills/skill.module';
import { MemoModule } from './modules/memos/memo.module';
import { MemoryModule } from './modules/memory/memory.module';
import { AgentTaskModule } from './modules/agent-tasks/agent-task.module';
import { PromptRegistryAdminModule } from './modules/prompt-registry/prompt-registry-admin.module';
import { AgentActionLogModule } from './modules/action-logs/agent-action-log.module';
import { InnerMessageModule } from './modules/inner-message/inner-message.module';
import { MessageCenterModule } from './modules/message-center/message-center.module';
import { UsageModule } from './modules/usage/usage.module';
import { ProviderModule } from './modules/providers/provider.module';
import { ProxyModule } from './modules/proxy/proxy.module';
import { AgentApiKeyModule } from './modules/agent-api-keys/agent-api-key.module';
import { ConnectorsModule } from './modules/connectors/connectors.module';
import { WorkQueueModule } from './modules/work-queue/work-queue.module';
import { HrEvaluationModule } from './modules/hr-evaluation/hr-evaluation.module';
import { LlmLogModule } from './modules/llm-logs/llm-log.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { McpModule } from './modules/mcp/mcp.module';
import { McpClientModule } from './modules/mcp-client/mcp-client.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.development', '.env'],
      load: [appConfig, databaseConfig, aiConfig, jwtConfig, memoryConfig],
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        const dbConfig = configService.get('database');
        return {
          uri: dbConfig.uri,
          ...dbConfig.options,
        };
      },
      inject: [ConfigService],
    }),
    InfraModule,
    ModelModule,
    ProviderModule,
    ProxyModule,
    AgentApiKeyModule,
    ConnectorsModule,
    WorkQueueModule,
    HrEvaluationModule,
    LlmLogModule,
    DashboardModule,
    ApiKeysModule,
    AgentTaskModule,
    PromptRegistryAdminModule,
    AgentActionLogModule,
    InnerMessageModule,
    MessageCenterModule,
    UsageModule,
    AgentModule,
    SkillModule,
    MemoModule,
    MemoryModule,
    McpModule,
    McpClientModule,
  ],
  controllers: [HealthController, AgentStreamController],
})
export class AgentsAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(InternalContextMiddleware).forRoutes('*');
  }
}
