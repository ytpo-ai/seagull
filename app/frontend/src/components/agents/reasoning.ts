import type { AIModel } from '../../types';

/** bot 推理等级档位（与 `AIModel.reasoning.effort` 对齐）。 */
export const REASONING_EFFORTS = ['low', 'medium', 'high', 'xhigh'] as const;

export type ReasoningEffort = NonNullable<NonNullable<AIModel['reasoning']>['effort']>;

export const isReasoningEffort = (value: unknown): value is ReasoningEffort =>
  typeof value === 'string' && (REASONING_EFFORTS as readonly string[]).includes(value);

/** 非 4 档值（含历史 none/minimal 与空值）归一为空字符串，语义等同「跟随模型」。 */
export const normalizeReasoningEffort = (value: unknown): ReasoningEffort | '' =>
  isReasoningEffort(value) ? value : '';

/** 详情页只读展示：未启用或非 4 档历史值时显示「跟随模型」。 */
export const formatReasoningEffortLabel = (enabled: boolean | undefined, effort: unknown): string => {
  if (!enabled) return '跟随模型';
  const normalized = normalizeReasoningEffort(effort);
  return normalized || '跟随模型';
};
