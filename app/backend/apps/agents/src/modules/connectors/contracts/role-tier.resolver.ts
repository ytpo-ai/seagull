import type { RoleTier } from '../../memory/memory-guardrail.service';
import type { CreateSessionInput } from './agent-connector.interface';

/**
 * 职级映射（D-007/D-032）：roleCode → 4 级能力模型（core_kernel/manager/executor/intern）。
 * - 历史 3 级职级已迁移为 4 级，本助手负责「能力轴」映射。
 * - `intern` = 临时拉起的外部 agent 工具（D-008），不由 roleCode 决定，由调用方显式传入。
 */

const ROLE_CODE_TIER_MAP: Record<string, RoleTier> = {
  'executive-lead': 'core_kernel',
  'human-resources-manager': 'core_kernel',
  'product-manager': 'manager',
  'technical-architect': 'manager',
  'software-architect': 'manager',
  'rd-project-manager': 'manager',
};

/**
 * Role codes bound through a non-claim channel rather than a seat claim. The
 * human-exclusive assistant is bound to a specific employee via
 * `Employee.exclusiveAssistantAgentId` (D-035), so it must not appear as a
 * claimable agent in the connector UI.
 */
const NON_CLAIMABLE_ROLE_CODES = new Set(['human-exclusive-assistant']);

export function resolveRoleTier(roleCode?: string): RoleTier {
  const normalized = String(roleCode || '').trim().toLowerCase();
  return ROLE_CODE_TIER_MAP[normalized] || 'executor';
}

/**
 * 认领范围（CONNECTOR_REQ-005）：默认仅 manager / executor / intern 可被认领，
 * core_kernel（核心层：executive-lead / human-resources-manager）不可认领，
 * 人类专属助理（human-exclusive-assistant）走 D-035 专属绑定、也不可认领。
 * 注：intern 不由 roleCode 派生（D-008 显式传入），本判定以「非 core_kernel」为准，
 * 使 manager/executor 及临时工均放行。
 */
export function isClaimableRoleTier(roleCode?: string): boolean {
  const normalized = String(roleCode || '').trim().toLowerCase();
  if (NON_CLAIMABLE_ROLE_CODES.has(normalized)) return false;
  return resolveRoleTier(normalized) !== 'core_kernel';
}

/** 场景默认上下文层（D-016）：优先级 = 启动配置 → 场景默认 → 全局默认 */
const SCENARIO_DEFAULT_LAYERS: Record<string, string[]> = {
  chat: ['identity', 'memory'],
  meeting: ['identity', 'memory', 'collaboration'],
  plan: ['identity', 'memory', 'plan'],
  'inner-message': ['identity', 'memory'],
};

const GLOBAL_DEFAULT_LAYERS = ['identity', 'memory'];

export function resolveContextLayers(
  scenario: string,
  startConfig?: CreateSessionInput['startConfig'],
): string[] {
  const base = SCENARIO_DEFAULT_LAYERS[String(scenario || '').trim().toLowerCase()] || GLOBAL_DEFAULT_LAYERS;

  let layers = [...base];

  const enabled = Array.isArray(startConfig?.enabledLayers) ? startConfig!.enabledLayers : [];
  const disabled = Array.isArray(startConfig?.disabledLayers) ? startConfig!.disabledLayers : [];

  for (const layer of enabled) {
    if (!layers.includes(layer)) layers.push(layer);
  }
  layers = layers.filter((layer) => !disabled.includes(layer));

  return layers;
}
