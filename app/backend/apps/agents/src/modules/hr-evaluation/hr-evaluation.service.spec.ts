import { HrEvaluationService } from './hr-evaluation.service';
import {
  computeDimensions,
  computeOverall,
  suggestModel,
  RunMetrics,
} from './contracts/hr-evaluation.types';

function run(overrides: Partial<RunMetrics> = {}): RunMetrics {
  return {
    qualityScore: 100,
    cost: 1,
    costBudget: 2,
    durationMs: 1000,
    durationBudgetMs: 2000,
    ...overrides,
  };
}

function buildService(overrides: { memoryGuardrail?: any } = {}) {
  const model: any = {
    create: async (doc: any) => ({ ...doc, _id: 'mongo-id' }),
    find: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ lean: () => ({ exec: async () => [] }) }) }) }) }),
    countDocuments: () => ({ exec: async () => 0 }),
  };
  const memoryGuardrail = overrides.memoryGuardrail || {
    recordEvaluation: async () => undefined,
  };
  return new HrEvaluationService(model, memoryGuardrail);
}

describe('hr-evaluation.types', () => {
  it('computeDimensions：预算内 cost/time → 1.0，quality=score/100', () => {
    const d = computeDimensions([run({ qualityScore: 80 })]);
    expect(d.quality).toBe(0.8);
    expect(d.costEfficiency).toBe(1);
    expect(d.timeEfficiency).toBe(1);
  });

  it('computeDimensions：超预算/超时按比例衰减', () => {
    const d = computeDimensions([run({ cost: 4, costBudget: 2, durationMs: 4000, durationBudgetMs: 2000 })]);
    expect(d.costEfficiency).toBe(0.5);
    expect(d.timeEfficiency).toBe(0.5);
  });

  it('computeOverall：0.5·q + 0.3·c + 0.2·t', () => {
    const overall = computeOverall({ quality: 0.8, costEfficiency: 1, timeEfficiency: 0.5 });
    expect(overall).toBeCloseTo(0.8 * 0.5 + 1 * 0.3 + 0.5 * 0.2, 4);
  });

  it('suggestModel：四分支', () => {
    expect(suggestModel({ quality: 0.8, costEfficiency: 1, timeEfficiency: 1 })).toContain('保持现状');
    expect(suggestModel({ quality: 0.3, costEfficiency: 1, timeEfficiency: 1 })).toContain('升级模型档位');
    expect(suggestModel({ quality: 0.8, costEfficiency: 0.3, timeEfficiency: 1 })).toContain('降级模型档位');
    expect(suggestModel({ quality: 0.3, costEfficiency: 0.3, timeEfficiency: 1 })).toContain('换模型');
  });
});

describe('HrEvaluationService', () => {
  it('evaluateAgent 持久化 3 维 + overall + 模型建议', async () => {
    const service = buildService();
    const doc = await service.evaluateAgent({
      agentId: 'agent-1',
      runs: [run({ qualityScore: 80 })],
    });
    expect(doc.agentId).toBe('agent-1');
    expect(doc.evaluator).toBe('hr-bot');
    expect(doc.dimensions.quality).toBe(0.8);
    expect(doc.feedback.modelSuggestion).toBeTruthy();
    expect(doc.overall).toBeGreaterThan(0);
  });

  it('applyMemoryWeight 调用 memoryGuardrail.recordEvaluation（② 记忆权重回流）', async () => {
    const calls: Array<{ id: string; patch: unknown }> = [];
    const service = buildService({
      memoryGuardrail: {
        recordEvaluation: async (id: string, patch: unknown) => {
          calls.push({ id, patch });
        },
      },
    });
    const n = await service.applyMemoryWeight([
      { memoryId: 'mem-1', outcomeScore: 0.9 },
      { memoryId: 'mem-2', outcomeScore: -0.5 },
    ]);
    expect(n).toBe(2);
    expect(calls).toHaveLength(2);
    expect(calls[0].id).toBe('mem-1');
  });
});
