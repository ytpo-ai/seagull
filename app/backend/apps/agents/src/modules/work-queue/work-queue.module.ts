import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WorkItem, WorkItemSchema } from '../../schemas/work-item.schema';
import { ConnectorEvent, ConnectorEventSchema } from '../../schemas/connector-event.schema';
import { WorkQueueService } from './work-queue.service';
import { WorkQueueController } from './work-queue.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkItem.name, schema: WorkItemSchema },
      { name: ConnectorEvent.name, schema: ConnectorEventSchema },
    ]),
  ],
  controllers: [WorkQueueController],
  providers: [WorkQueueService],
  exports: [WorkQueueService],
})
export class WorkQueueModule {}
