import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AgentRunEvaluation,
  AgentRunEvaluationSchema,
} from '../../schemas/agent-run-evaluation.schema';
import { MemoryModule } from '../memory/memory.module';
import { HrEvaluationService } from './hr-evaluation.service';
import { HrEvaluationController } from './hr-evaluation.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AgentRunEvaluation.name, schema: AgentRunEvaluationSchema },
    ]),
    MemoryModule,
  ],
  controllers: [HrEvaluationController],
  providers: [HrEvaluationService],
  exports: [HrEvaluationService],
})
export class HrEvaluationModule {}
