import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WorkItem, WorkItemSchema } from '../../schemas/work-item.schema';
import { ConnectorEvent, ConnectorEventSchema } from '../../schemas/connector-event.schema';
import { InnerMessage, InnerMessageSchema } from '../../schemas/inner-message.schema';
import { WorkQueueService } from './work-queue.service';
import { WorkQueueController } from './work-queue.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkItem.name, schema: WorkItemSchema },
      { name: ConnectorEvent.name, schema: ConnectorEventSchema },
      { name: InnerMessage.name, schema: InnerMessageSchema },
    ]),
  ],
  controllers: [WorkQueueController],
  providers: [WorkQueueService],
  exports: [WorkQueueService],
})
export class WorkQueueModule {}
