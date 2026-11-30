import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { WorkItem, WorkItemSchema } from '../../schemas/work-item.schema';
import { LlmLog, LlmLogSchema } from '../../schemas/llm-log.schema';
import { Agent, AgentSchema } from '../../schemas/agent.schema';
import { BotCheckin, BotCheckinSchema } from '../../schemas/bot-checkin.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkItem.name, schema: WorkItemSchema },
      { name: LlmLog.name, schema: LlmLogSchema },
      { name: Agent.name, schema: AgentSchema },
      { name: BotCheckin.name, schema: BotCheckinSchema },
    ]),
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
