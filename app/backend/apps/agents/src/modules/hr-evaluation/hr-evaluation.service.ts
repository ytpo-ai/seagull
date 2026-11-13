import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import {
  AgentRunEvaluation,
  AgentRunEvaluationDocument,
  EvaluatorKind,
} from '../../schemas/agent-run-evaluation.schema';
import { MemoryGuardrailService } from '../memory/memory-guardrail.service';
import {
  computeDimensions,
  computeOverall,
  RunMetrics,
  suggestModel,
} from './contracts/hr-evaluation.types';

export interface EvaluateAgentInput {
  agentId: string;
  evaluator?: EvaluatorKind;
  runs: RunMetrics[];
  periodFrom?: string;
  periodTo?: string;
}

/**
 * HR 自动考核服务（EVALUATION_FEEDBACK_AND_SKILL.MD §1）：3 维评分 + 反馈两路。
 * - ① 模型配置建议（写入 evaluation.feedback.modelSuggestion）。
 * - ② 记忆权重回流（调用 MemoryGuardrailService.recordEvaluation，复用 M1 编排层元数据）。
 */
@Injectable()
export class HrEvaluationService {
  constructor(
    @InjectModel(AgentRunEvaluation.name)
    private readonly evaluationModel: Model<AgentRunEvaluationDocument>,
    private readonly memoryGuardrail: MemoryGuardrailService,
  ) {}

  /** 对单个 agent 执行考核：计算 3 维 + overall + 模型建议，持久化评价记录 */
  async evaluateAgent(input: EvaluateAgentInput): Promise<AgentRunEvaluationDocument> {
    const dimensions = computeDimensions(input.runs);
    const overall = computeOverall(dimensions);
    const modelSuggestion = suggestModel(dimensions);

    return this.evaluationModel.create({
      id: randomUUID(),
      agentId: input.agentId,
      evaluator: input.evaluator || 'hr-bot',
      dimensions,
      overall,
      feedback: {
        modelSuggestion,
        memoryWeightAdjust: [],
      },
      periodFrom: input.periodFrom,
      periodTo: input.periodTo,
    });
  }

  /** ② 记忆权重回流：对「引用后 outcome 好/坏」的记忆调整权重（复用编排层元数据护栏） */
  async applyMemoryWeight(
    adjustments: Array<{ memoryId: string; outcomeScore?: number; importance?: number }>,
  ): Promise<number> {
    for (const adj of adjustments) {
      await this.memoryGuardrail.recordEvaluation(adj.memoryId, {
        outcomeScore: adj.outcomeScore,
        importance: adj.importance,
      });
    }
    return adjustments.length;
  }

  async list(
    agentId?: string,
    filter: { page?: number; pageSize?: number } = {},
  ): Promise<{ total: number; page: number; pageSize: number; items: AgentRunEvaluation[] }> {
    const page = Math.max(1, Number(filter.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(filter.pageSize) || 20));
    const query: Record<string, unknown> = {};
    if (agentId) query.agentId = agentId;

    const [items, total] = await Promise.all([
      this.evaluationModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean()
        .exec(),
      this.evaluationModel.countDocuments(query).exec(),
    ]);

    return { total, page, pageSize, items };
  }
}
