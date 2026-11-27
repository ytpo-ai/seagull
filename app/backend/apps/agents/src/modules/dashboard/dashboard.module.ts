import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { ConnectorSession, ConnectorSessionSchema } from '../../schemas/connector-session.schema';
import { WorkItem, WorkItemSchema } from '../../schemas/work-item.schema';
import { LlmLog, LlmLogSchema } from '../../schemas/llm-log.schema';
import { Agent, AgentSchema } from '../../schemas/agent.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ConnectorSession.name, schema: ConnectorSessionSchema },
      { name: WorkItem.name, schema: WorkItemSchema },
      { name: LlmLog.name, schema: LlmLogSchema },
      { name: Agent.name, schema: AgentSchema },
    ]),
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
