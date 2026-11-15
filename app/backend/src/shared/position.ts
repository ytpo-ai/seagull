/**
 * 岗位（Position）枚举 —— 与 EmployeeRole、4 级能力职级（core_kernel/manager/executor/intern）解耦。
 *
 * - 人类员工拥有一个岗位（position），专属助理继承该岗位。
 * - 每个岗位至多一个「助理模版」Bot（Agent.assistantTemplatePosition）。
 * - 取值草案见 docs/plan/EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN.md §8，待产品最终确认。
 */

export const POSITIONS = [
  'management',
  'product',
  'engineering',
  'design',
  'operations',
  'marketing',
  'hr_admin',
  'finance',
] as const;

export type Position = (typeof POSITIONS)[number];

const POSITION_SET = new Set<string>(POSITIONS);

export function isPosition(value: unknown): value is Position {
  return typeof value === 'string' && POSITION_SET.has(value);
}

export function normalizePosition(value: unknown): Position | undefined {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }
  return isPosition(normalized) ? normalized : undefined;
}
