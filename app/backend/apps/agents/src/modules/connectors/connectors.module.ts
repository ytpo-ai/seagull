import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Agent, AgentSchema } from '../../schemas/agent.schema';
import { AgentRole, AgentRoleSchema } from '../../schemas/agent-role.schema';
import { Provider, ProviderSchema } from '../../schemas/provider.schema';
import { ModelRegistry, ModelRegistrySchema } from '../../schemas/model-registry.schema';
import { AgentMessage, AgentMessageSchema } from '../../schemas/agent-message.schema';
import { AgentActionLog, AgentActionLogSchema } from '../../schemas/agent-action-log.schema';
import { ConnectorSession, ConnectorSessionSchema } from '../../schemas/connector-session.schema';
import { ConnectorEvent, ConnectorEventSchema } from '../../schemas/connector-event.schema';
import { AgentApiKeyModule } from '../agent-api-keys/agent-api-key.module';
import { MemoryModule } from '../memory/memory.module';
import { ProxyModule } from '../proxy/proxy.module';
import { ModelModule } from '../models/model.module';
import { ConnectorRegistry } from './connector-registry.service';
import { InternalConnector } from './internal/internal.connector';
import { LlmProxyService } from './llm-proxy/llm-proxy.service';
import { LlmProxyController } from './llm-proxy/llm-proxy.controller';
import { ConnectorSessionService } from './connector-session.service';
import { ConnectorSessionController } from './connector-session.controller';
import { ConnectorEventService } from './connector-event.service';
import { ConnectorEventController } from './connector-event.controller';
import { TaskAcquisitionService } from './task-acquisition.service';
import { TaskAcquisitionController } from './task-acquisition.controller';
import { ConnectorHarnessRegistry } from './harness/connector-harness.registry';
import { ConnectorDaemon } from './daemon/connector-daemon.service';
import { ConnectorProcessService } from './daemon/connector-process.service';
import { WorkQueueModule } from '../work-queue/work-queue.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Agent.name, schema: AgentSchema },
      { name: AgentRole.name, schema: AgentRoleSchema },
      { name: Provider.name, schema: ProviderSchema },
      { name: ModelRegistry.name, schema: ModelRegistrySchema },
      { name: AgentMessage.name, schema: AgentMessageSchema },
      { name: AgentActionLog.name, schema: AgentActionLogSchema },
      { name: ConnectorSession.name, schema: ConnectorSessionSchema },
      { name: ConnectorEvent.name, schema: ConnectorEventSchema },
    ]),
    AgentApiKeyModule,
    MemoryModule,
    ProxyModule,
    ModelModule,
    WorkQueueModule,
  ],
  controllers: [LlmProxyController, ConnectorSessionController, ConnectorEventController, TaskAcquisitionController],
  providers: [
    InternalConnector,
    ConnectorRegistry,
    LlmProxyService,
    ConnectorSessionService,
    ConnectorEventService,
    TaskAcquisitionService,
    ConnectorHarnessRegistry,
    ConnectorDaemon,
    ConnectorProcessService,
  ],
  exports: [
    InternalConnector,
    ConnectorRegistry,
    LlmProxyService,
    ConnectorSessionService,
    ConnectorEventService,
    TaskAcquisitionService,
    ConnectorHarnessRegistry,
    ConnectorDaemon,
    ConnectorProcessService,
  ],
})
export class ConnectorsModule {}
