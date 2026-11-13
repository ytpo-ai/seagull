import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Agent, AgentSchema } from '../../schemas/agent.schema';
import { AgentRole, AgentRoleSchema } from '../../schemas/agent-role.schema';
import { Provider, ProviderSchema } from '../../schemas/provider.schema';
import { ModelRegistry, ModelRegistrySchema } from '../../schemas/model-registry.schema';
import { AgentMessage, AgentMessageSchema } from '../../schemas/agent-message.schema';
import { AgentApiKeyModule } from '../agent-api-keys/agent-api-key.module';
import { MemoryModule } from '../memory/memory.module';
import { ProxyModule } from '../proxy/proxy.module';
import { ModelModule } from '../models/model.module';
import { ConnectorRegistry } from './connector-registry.service';
import { InternalConnector } from './internal/internal.connector';
import { LlmProxyService } from './llm-proxy/llm-proxy.service';
import { LlmProxyController } from './llm-proxy/llm-proxy.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Agent.name, schema: AgentSchema },
      { name: AgentRole.name, schema: AgentRoleSchema },
      { name: Provider.name, schema: ProviderSchema },
      { name: ModelRegistry.name, schema: ModelRegistrySchema },
      { name: AgentMessage.name, schema: AgentMessageSchema },
    ]),
    AgentApiKeyModule,
    MemoryModule,
    ProxyModule,
    ModelModule,
  ],
  controllers: [LlmProxyController],
  providers: [InternalConnector, ConnectorRegistry, LlmProxyService],
  exports: [InternalConnector, ConnectorRegistry, LlmProxyService],
})
export class ConnectorsModule {}
