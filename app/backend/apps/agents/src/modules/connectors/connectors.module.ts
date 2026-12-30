import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Agent, AgentSchema } from '../../schemas/agent.schema';
import { AgentRole, AgentRoleSchema } from '../../schemas/agent-role.schema';
import { Provider, ProviderSchema } from '../../schemas/provider.schema';
import { ModelRegistry, ModelRegistrySchema } from '../../schemas/model-registry.schema';
import { AgentMessage, AgentMessageSchema } from '../../schemas/agent-message.schema';
import { AgentPart, AgentPartSchema } from '../../schemas/agent-part.schema';
import { AgentSession, AgentSessionSchema } from '../../schemas/agent-session.schema';
import { AgentActionLog, AgentActionLogSchema } from '../../schemas/agent-action-log.schema';
import { ConnectorSession, ConnectorSessionSchema } from '../../schemas/connector-session.schema';
import { ConnectorEvent, ConnectorEventSchema } from '../../schemas/connector-event.schema';
import { SeatClaim, SeatClaimSchema } from '../../schemas/seat-claim.schema';
import { LlmLog, LlmLogSchema } from '../../schemas/llm-log.schema';
import { ConnectorClient, ConnectorClientSchema } from '../../schemas/connector-client.schema';
import { ConnectorClientToolStatus, ConnectorClientToolStatusSchema } from '../../schemas/connector-client-tool-status.schema';
import { Skill, SkillSchema } from '../../schemas/agent-skill.schema';
import { Employee, EmployeeSchema } from '../../../../../src/shared/schemas/employee.schema';
import { AgentApiKeyModule } from '../agent-api-keys/agent-api-key.module';
import { MemoryModule } from '../memory/memory.module';
import { ProxyModule } from '../proxy/proxy.module';
import { ModelModule } from '../models/model.module';
import { WorkQueueModule } from '../work-queue/work-queue.module';
import { ToolModule } from '../tools/tool.module';
import { ConnectorRegistry } from './connector-registry.service';
import { InternalConnector } from './internal/internal.connector';
import { LlmProxyService } from './llm-proxy/llm-proxy.service';
import { LlmProxyController } from './llm-proxy/llm-proxy.controller';
import { ConnectorSessionService } from './connector-session.service';
import { ConnectorSessionController } from './connector-session.controller';
import { ConnectorEventService } from './connector-event.service';
import { ConnectorEventController } from './connector-event.controller';
import { SeatClaimService } from './seat-claim/seat-claim.service';
import { SeatClaimController } from './seat-claim/seat-claim.controller';
import { ConnectorClientService } from './connector-client/connector-client.service';
import { ConnectorGatewayService } from './gateway/connector-gateway.service';
import { ConnectorGatewayController } from './gateway/connector-gateway.controller';
import { ConnectorsInternalController } from './connectors-internal.controller';
import { LlmLogModule } from '../llm-logs/llm-log.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Agent.name, schema: AgentSchema },
      { name: AgentRole.name, schema: AgentRoleSchema },
      { name: Provider.name, schema: ProviderSchema },
      { name: ModelRegistry.name, schema: ModelRegistrySchema },
      { name: AgentMessage.name, schema: AgentMessageSchema },
      { name: AgentPart.name, schema: AgentPartSchema },
      { name: AgentSession.name, schema: AgentSessionSchema },
      { name: AgentActionLog.name, schema: AgentActionLogSchema },
      { name: ConnectorSession.name, schema: ConnectorSessionSchema },
      { name: ConnectorEvent.name, schema: ConnectorEventSchema },
      { name: LlmLog.name, schema: LlmLogSchema },
      { name: SeatClaim.name, schema: SeatClaimSchema },
      { name: ConnectorClient.name, schema: ConnectorClientSchema },
      { name: ConnectorClientToolStatus.name, schema: ConnectorClientToolStatusSchema },
      { name: Employee.name, schema: EmployeeSchema },
      { name: Skill.name, schema: SkillSchema },
    ]),
    AgentApiKeyModule,
    MemoryModule,
    ProxyModule,
    ModelModule,
    WorkQueueModule,
    ToolModule,
    LlmLogModule,
  ],
  controllers: [
    LlmProxyController,
    ConnectorSessionController,
    ConnectorEventController,
    SeatClaimController,
    ConnectorGatewayController,
    ConnectorsInternalController,
  ],
  providers: [
    InternalConnector,
    ConnectorRegistry,
    LlmProxyService,
    ConnectorSessionService,
    ConnectorEventService,
    SeatClaimService,
    ConnectorClientService,
    ConnectorGatewayService,
  ],
  exports: [
    InternalConnector,
    ConnectorRegistry,
    LlmProxyService,
    ConnectorSessionService,
    ConnectorEventService,
    SeatClaimService,
    ConnectorClientService,
    ConnectorGatewayService,
  ],
})
export class ConnectorsModule {}
