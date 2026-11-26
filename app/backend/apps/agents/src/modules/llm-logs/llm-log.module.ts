import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LlmLog, LlmLogSchema } from '../../schemas/llm-log.schema';
import { Agent, AgentSchema } from '../../schemas/agent.schema';
import { ConnectorClient, ConnectorClientSchema } from '../../schemas/connector-client.schema';
import { Employee, EmployeeSchema } from '../../../../../src/shared/schemas/employee.schema';
import { LlmLogService } from './llm-log.service';
import { LlmLogController } from './llm-log.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LlmLog.name, schema: LlmLogSchema },
      { name: Agent.name, schema: AgentSchema },
      { name: ConnectorClient.name, schema: ConnectorClientSchema },
      { name: Employee.name, schema: EmployeeSchema },
    ]),
  ],
  controllers: [LlmLogController],
  providers: [LlmLogService],
  exports: [LlmLogService],
})
export class LlmLogModule {}
