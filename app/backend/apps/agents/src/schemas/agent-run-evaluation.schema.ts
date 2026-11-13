import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AgentRunEvaluationDocument = AgentRunEvaluation & Document;

export type EvaluatorKind = 'human' | 'hr-bot';

/**
 * HR 自动考核 / 人类验收打分的评价记录（EVALUATION_FEEDBACK_AND_SKILL.MD §1.3）。
 * - 3 维评分：quality（完成质量）/ costEfficiency（成本效率）/ timeEfficiency（时间效率），0-1。
 * - overall = 0.5·quality + 0.3·costEfficiency + 0.2·timeEfficiency。
 * - 反馈两路（第一版）：① 模型配置建议；② 记忆权重回流。
 */
@Schema({ timestamps: true, collection: 'agent_run_evaluations' })
export class AgentRunEvaluation {
  @Prop({ required: true, unique: true })
  id: string;

  @Prop({ required: true, index: true })
  agentId: string;

  /** 关联的 run（单次）或空（周期聚合） */
  @Prop()
  runId?: string;

  @Prop({ required: true, enum: ['human', 'hr-bot'], default: 'hr-bot' })
  evaluator: EvaluatorKind;

  @Prop({
    type: {
      quality: { type: Number, required: true },
      costEfficiency: { type: Number, required: true },
      timeEfficiency: { type: Number, required: true },
    },
    required: true,
  })
  dimensions: {
    quality: number;
    costEfficiency: number;
    timeEfficiency: number;
  };

  @Prop({ required: true })
  overall: number;

  @Prop({
    type: {
      modelSuggestion: { type: String, default: '' },
      memoryWeightAdjust: {
        type: [
          {
            memoryId: { type: String, required: true },
            delta: { type: Number, default: 0 },
            outcomeScore: { type: Number, default: 0 },
          },
        ],
        default: [],
      },
    },
    default: {},
  })
  feedback: {
    modelSuggestion?: string;
    memoryWeightAdjust?: Array<{ memoryId: string; delta: number; outcomeScore: number }>;
  };

  @Prop()
  periodFrom?: string;

  @Prop()
  periodTo?: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const AgentRunEvaluationSchema = SchemaFactory.createForClass(AgentRunEvaluation);

AgentRunEvaluationSchema.index({ agentId: 1, createdAt: -1 });
AgentRunEvaluationSchema.index({ evaluator: 1, createdAt: -1 });
