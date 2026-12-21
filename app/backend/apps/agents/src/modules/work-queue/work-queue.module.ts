import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WorkItem, WorkItemSchema } from '../../schemas/work-item.schema';
import { ConnectorEvent, ConnectorEventSchema } from '../../schemas/connector-event.schema';
import { InnerMessage, InnerMessageSchema } from '../../schemas/inner-message.schema';
import { Skill, SkillSchema } from '../../schemas/agent-skill.schema';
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
    ]),
  ],
  controllers: [WorkQueueController],
  providers: [WorkQueueService, InternalApiClient],
  exports: [WorkQueueService],
})
export class WorkQueueModule {}
