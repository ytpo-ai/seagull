import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WorkItem, WorkItemSchema } from '../../schemas/work-item.schema';
import { ConnectorEvent, ConnectorEventSchema } from '../../schemas/connector-event.schema';
import { InnerMessage, InnerMessageSchema } from '../../schemas/inner-message.schema';
import { Skill, SkillSchema } from '../../schemas/agent-skill.schema';
import { SeatClaim, SeatClaimSchema } from '../../schemas/seat-claim.schema';
import { ConnectorSession, ConnectorSessionSchema } from '../../schemas/connector-session.schema';
import { Agent, AgentSchema } from '@agent/schemas/agent.schema';
import { WorkQueueService } from './work-queue.service';
import { WorkQueueController } from './work-queue.controller';
import { InternalApiClient } from '../tools/internal-api-client.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkItem.name, schema: WorkItemSchema },
      { name: ConnectorEvent.name, schema: ConnectorEventSchema },
      { name: InnerMessage.name, schema: InnerMessageSchema },
      { name: Skill.name, schema: SkillSchema },
      { name: SeatClaim.name, schema: SeatClaimSchema },
      { name: ConnectorSession.name, schema: ConnectorSessionSchema },
      { name: Agent.name, schema: AgentSchema },
    ]),
  ],
  controllers: [WorkQueueController],
  providers: [WorkQueueService, InternalApiClient],
  exports: [WorkQueueService],
})
export class WorkQueueModule {}
