/**
 * Agent 能力职级（4 级）—— 产品唯一真相（D-005 / D-007 / D-032）。
 *
 * - `core_kernel` 高管（决策/审批）：executive-lead、human-resources-manager
 * - `manager`     经理层（规划/监督）：product-manager、technical-architect、software-architect、rd-project-manager
 * - `executor`    执行层（有长期记忆、无规划）：其余 roleCode（含 human-exclusive-assistant）
 * - `intern`      实习生（一次性、无长期记忆）：临时拉起的外部 agent 工具
 *
 * 与员工层级（admin/employee，见 role-tier.ts 的旧 3 级实现）是两套独立体系。
 */

export const AGENT_TIERS = ['core_kernel', 'manager', 'executor', 'intern'] as const;

export type AgentTier = (typeof AGENT_TIERS)[number];

const AGENT_ROLE_CODE_TIER_MAP: Record<string, AgentTier> = {
  'executive-lead': 'core_kernel',
  'human-resources-manager': 'core_kernel',
  'product-manager': 'manager',
  'technical-architect': 'manager',
  'software-architect': 'manager',
  'rd-project-manager': 'manager',
};

/** D-032 委托方向：向下逐级、可越级；同级不互派。 */
const ALLOWED_DELEGATION_DIRECTIONS = new Set<string>([
  'core_kernel>manager',
  'core_kernel>executor',
  'core_kernel>intern',
  'manager>executor',
  'manager>intern',
  'executor>intern',
]);

export function hasPresetTierByAgentRoleCode(roleCode?: string): boolean {
  const normalized = String(roleCode || '').trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return Object.prototype.hasOwnProperty.call(AGENT_ROLE_CODE_TIER_MAP, normalized);
}

export function isAgentTier(value: unknown): value is AgentTier {
  return typeof value === 'string' && (AGENT_TIERS as readonly string[]).includes(value);
}

export function normalizeAgentTier(value: unknown): AgentTier | undefined {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }
  return isAgentTier(normalized) ? normalized : undefined;
}

export function getTierByAgentRoleCode(roleCode?: string): AgentTier {
  const normalized = String(roleCode || '').trim().toLowerCase();
  if (!normalized) {
    return 'executor';
  }
  return AGENT_ROLE_CODE_TIER_MAP[normalized] || 'executor';
}

export function canDelegateAcrossTier(sourceTier: AgentTier, targetTier: AgentTier): boolean {
  return ALLOWED_DELEGATION_DIRECTIONS.has(`${sourceTier}>${targetTier}`);
}
