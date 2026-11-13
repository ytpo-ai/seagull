/** HR 自动考核（3 维）的纯函数：维度计算 + 综合分 + 模型建议（EVALUATION_FEEDBACK_AND_SKILL.MD §1.2/§1.4） */

export interface EvaluationDimensions {
  quality: number; // 0-1 完成质量
  costEfficiency: number; // 0-1 成本效率
  timeEfficiency: number; // 0-1 时间效率
}

/** 单次 run 的度量（由 run_scores / usage / action-logs 聚合而来） */
export interface RunMetrics {
  /** 完成质量 0-100（run_scores.score，满分 100 扣分制） */
  qualityScore: number;
  /** 本次 run 实际成本（$） */
  cost: number;
  /** 本次 run 成本预算（$） */
  costBudget: number;
  /** 本次 run 时长（ms） */
  durationMs: number;
  /** 本次 run 时长预算（ms） */
  durationBudgetMs: number;
}

export const WEIGHT_QUALITY = 0.5;
export const WEIGHT_COST = 0.3;
export const WEIGHT_TIME = 0.2;

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function avg(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** 3 维评分：quality=score/100；cost/time 用「预算内→1，超预算→按比例衰减」 */
export function computeDimensions(runs: RunMetrics[]): EvaluationDimensions {
  if (!runs.length) {
    return { quality: 0, costEfficiency: 0, timeEfficiency: 0 };
  }
  const quality = clamp01(avg(runs.map((r) => (r.qualityScore ?? 0) / 100)));
  const costEfficiency = clamp01(
    avg(
      runs.map((r) => (r.costBudget > 0 ? Math.min(1, r.costBudget / Math.max(r.cost, 0.0001)) : 1)),
    ),
  );
  const timeEfficiency = clamp01(
    avg(
      runs.map((r) => (r.durationBudgetMs > 0 ? Math.min(1, r.durationBudgetMs / Math.max(r.durationMs, 1)) : 1)),
    ),
  );
  return {
    quality: round4(quality),
    costEfficiency: round4(costEfficiency),
    timeEfficiency: round4(timeEfficiency),
  };
}

export function computeOverall(d: EvaluationDimensions): number {
  return round4(WEIGHT_QUALITY * d.quality + WEIGHT_COST * d.costEfficiency + WEIGHT_TIME * d.timeEfficiency);
}

/** 模型配置建议（① 反馈路）：结合 D-022 档位路由的降档/升档建议 */
export function suggestModel(d: EvaluationDimensions): string {
  const lowQuality = d.quality < 0.5;
  const highCost = d.costEfficiency < 0.6;
  if (lowQuality && highCost) {
    return '完成质量偏低且成本偏高：建议换模型（尝试更高质量档位）并复查任务粒度与 prompt，避免低质高耗。';
  }
  if (lowQuality) {
    return '完成质量偏低：建议升级模型档位（high/medium）或更换模型，并检查注入的 skill/prompt 是否匹配场景。';
  }
  if (highCost) {
    return '成本效率偏低：质量已达标，建议降级模型档位（low/medium）以降低成本（D-022 档位路由）。';
  }
  return '当前模型配置合理，保持现状。';
}
