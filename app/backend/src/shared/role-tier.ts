/**
 * 员工层级（旧 3 级）—— 员工侧使用，与 Agent 能力职级（4 级，见 agent-tier.ts）是两套独立体系。
 *
 * 注意：D-037 已将员工层级收敛为 `admin/employee` 2 级，本 3 级实现是旧代码、待迁移退役；
 * 本次任务仅迁移 Agent tier，员工 tier 保持现状以控制范围。
 */

export const AGENT_ROLE_TIERS = ['leadership', 'operations', 'temporary'] as const;

export type AgentRoleTier = (typeof AGENT_ROLE_TIERS)[number];

const EMPLOYEE_ROLE_TIER_MAP: Record<string, AgentRoleTier> = {
  founder: 'leadership',
  co_founder: 'leadership',
  ceo: 'leadership',
  cto: 'leadership',
  manager: 'operations',
  senior: 'operations',
  junior: 'operations',
  intern: 'temporary',
};

export function isAgentRoleTier(value: unknown): value is AgentRoleTier {
  return typeof value === 'string' && AGENT_ROLE_TIERS.includes(value as AgentRoleTier);
}

export function normalizeAgentRoleTier(value: unknown): AgentRoleTier | undefined {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }
  if (isAgentRoleTier(normalized)) {
    return normalized;
  }
  return undefined;
}

export function getTierByEmployeeRole(role?: string): AgentRoleTier {
  const normalized = String(role || '').trim().toLowerCase();
  if (!normalized) {
    return 'operations';
  }
  return EMPLOYEE_ROLE_TIER_MAP[normalized] || 'operations';
}
