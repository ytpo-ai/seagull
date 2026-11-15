/**
 * 员工层级（2 级）—— D-037：`admin（管理员）/ employee（普通员工）`，与 Agent 能力职级（4 级，见 agent-tier.ts）是两套独立体系。
 *
 * 本文件函数名沿用历史命名（AgentRoleTier 等），实际承载的是「员工层级」语义。
 * 旧 3 级（leadership/operations/temporary）已废弃，见迁移脚本 scripts/migrate/agent-tier-4-level.ts（或按需单独迁移 employee tier）。
 */

export const AGENT_ROLE_TIERS = ['admin', 'employee'] as const;

export type AgentRoleTier = (typeof AGENT_ROLE_TIERS)[number];

const EMPLOYEE_ROLE_TIER_MAP: Record<string, AgentRoleTier> = {
  founder: 'admin',
  co_founder: 'admin',
  ceo: 'admin',
  cto: 'admin',
  manager: 'employee',
  senior: 'employee',
  junior: 'employee',
  intern: 'employee',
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
    return 'employee';
  }
  return EMPLOYEE_ROLE_TIER_MAP[normalized] || 'employee';
}
