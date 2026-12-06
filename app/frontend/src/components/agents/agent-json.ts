import type { Agent, AIModel, Skill } from '../../types';
import type { AgentBusinessRole, AgentTier } from '../../services/agentService';
import type { CreateAgentPayload } from './types';
import { getTierLabel, normalizeTier } from './utils';

/**
 * Bot JSON 导入/导出工具（REQ-0204）。
 *
 * 导出采用「白名单」构造，确保不会把渠道（model.providerId）、API Key、
 * 专属助理模版等敏感/环境相关字段带出去。
 */

const AGENT_TIER_VALUES: AgentTier[] = ['core_kernel', 'manager', 'executor', 'intern'];

/** 导出时显式丢弃的字段（仅用于文档/测试断言，实际以白名单为准）。 */
export const AGENT_JSON_EXCLUDED_FIELDS = [
  'id',
  '_id',
  'seed',
  'lifecycleStatus',
  'createdAt',
  'updatedAt',
  'salary',
  'performanceScore',
  'projectRole',
  'position',
  'assistantTemplatePosition',
  'assistantTemplateScope',
  'apiKeyId',
  'projectId',
  'personality',
  'learningAbility',
  'config',
] as const;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const sanitizeModel = (model?: AIModel): Record<string, unknown> | undefined => {
  if (!model) return undefined;

  const sanitized: Record<string, unknown> = {
    id: model.id,
    name: model.name,
    provider: model.provider,
    model: model.model,
    maxTokens: model.maxTokens,
  };

  if (model.temperature !== undefined) sanitized.temperature = model.temperature;
  if (model.topP !== undefined) sanitized.topP = model.topP;

  if (model.reasoning) {
    const reasoning: Record<string, unknown> = {
      enabled: Boolean(model.reasoning.enabled),
    };
    if (model.reasoning.effort !== undefined) reasoning.effort = model.reasoning.effort;
    if (model.reasoning.verbosity !== undefined) reasoning.verbosity = model.reasoning.verbosity;
    sanitized.reasoning = reasoning;
  }

  return sanitized;
};

export interface BuildAgentExportOptions {
  /** skill id → slug 映射；导出时优先输出 slug，未命中则回退原始 id。 */
  skillSlugMap?: Map<string, string>;
}

const mapSkillIdsToSlugs = (
  skillIds: string[] | undefined,
  skillSlugMap?: Map<string, string>,
): string[] => (skillIds || []).map((skillId) => skillSlugMap?.get(skillId) || skillId);

/**
 * 构造可导出的 Bot 配置对象。
 *
 * 不包含渠道 / API Key / 专属助理模版等敏感字段；
 * 同时按产品约定排除 projectId、personality、learningAbility、config，
 * 导入时这些设置统一回到默认值。
 */
export const buildAgentExport = (
  agent: Agent,
  options: BuildAgentExportOptions = {},
): Record<string, unknown> => {
  const payload: Record<string, unknown> = {
    name: agent.name,
    roleId: agent.roleId,
    tier: agent.tier,
    model: sanitizeModel(agent.model),
    capabilities: agent.capabilities || [],
    systemPrompt: agent.systemPrompt || '',
    isActive: agent.isActive,
    tools: agent.tools || [],
    skills: mapSkillIdsToSlugs(agent.skills, options.skillSlugMap),
    defaultActiveSkillIds: mapSkillIdsToSlugs(agent.defaultActiveSkillIds, options.skillSlugMap),
    permissions: agent.permissions || [],
  };

  if (agent.promptTemplateRef?.scene && agent.promptTemplateRef?.role) {
    payload.promptTemplateRef = {
      scene: agent.promptTemplateRef.scene,
      role: agent.promptTemplateRef.role,
    };
  }

  return payload;
};

export const buildAgentJsonText = (
  agent: Agent,
  options: BuildAgentExportOptions = {},
): string => JSON.stringify(buildAgentExport(agent, options), null, 2);

/** 生成安全的下载文件名：去掉路径分隔符等非法字符。 */
export const buildAgentJsonFilename = (name?: string): string => {
  const safeName = String(name || 'bot')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${safeName || 'bot'}.json`;
};

export const copyTextToClipboard = async (text: string): Promise<void> => {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Clipboard API 在非安全上下文/权限受限时可能 reject，继续走兜底方案。
    }
  }

  if (typeof document === 'undefined') {
    throw new Error('当前环境不支持剪贴板');
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  document.body.removeChild(textarea);

  if (!copied) {
    throw new Error('复制失败');
  }
};

/** 触发浏览器下载 JSON 文件。 */
export const downloadJsonFile = (filename: string, content: string): void => {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const readStringArray = (value: unknown, field: string, errors: string[]): string[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    errors.push(`${field} 必须是字符串数组`);
    return [];
  }

  const result: string[] = [];
  value.forEach((item, index) => {
    if (typeof item !== 'string') {
      errors.push(`${field}[${index}] 必须是字符串`);
      return;
    }
    const trimmed = item.trim();
    if (trimmed) result.push(trimmed);
  });
  return result;
};

const readOptionalNumber = (
  value: unknown,
  field: string,
  errors: string[],
): number | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${field} 必须是数字`);
    return undefined;
  }
  return value;
};

const parseModel = (value: unknown, errors: string[]): CreateAgentPayload['model'] | undefined => {
  if (!isPlainObject(value)) {
    errors.push('缺少必填字段 model（模型配置）');
    return undefined;
  }

  const id = isNonEmptyString(value.id) ? value.id.trim() : '';
  const name = isNonEmptyString(value.name) ? value.name.trim() : '';
  const provider = isNonEmptyString(value.provider) ? value.provider.trim() : '';
  const model = isNonEmptyString(value.model) ? value.model.trim() : '';

  if (!id || !name || !provider || !model) {
    errors.push('model 缺少必要字段：id / name / provider / model');
  }

  const maxTokens = readOptionalNumber(value.maxTokens, 'model.maxTokens', errors) ?? 4096;
  const temperature = readOptionalNumber(value.temperature, 'model.temperature', errors);
  const topP = readOptionalNumber(value.topP, 'model.topP', errors);
  const providerId = isNonEmptyString(value.providerId) ? value.providerId.trim() : undefined;

  let reasoning: CreateAgentPayload['model']['reasoning'];
  if (value.reasoning !== undefined && value.reasoning !== null) {
    if (!isPlainObject(value.reasoning)) {
      errors.push('model.reasoning 必须是对象');
    } else {
      const enabled = value.reasoning.enabled;
      if (enabled !== undefined && typeof enabled !== 'boolean') {
        errors.push('model.reasoning.enabled 必须是布尔值');
      }
      const effort = value.reasoning.effort;
      const verbosity = value.reasoning.verbosity;
      reasoning = {
        enabled: enabled === true,
        ...(effort === 'none' ||
        effort === 'minimal' ||
        effort === 'low' ||
        effort === 'medium' ||
        effort === 'high' ||
        effort === 'xhigh'
          ? { effort }
          : {}),
        ...(verbosity === 'low' || verbosity === 'medium' || verbosity === 'high'
          ? { verbosity }
          : {}),
      };
    }
  }

  return {
    id,
    name,
    provider,
    model,
    maxTokens,
    ...(temperature !== undefined ? { temperature } : {}),
    ...(topP !== undefined ? { topP } : {}),
    ...(providerId ? { providerId } : {}),
    ...(reasoning ? { reasoning } : {}),
  };
};

/**
 * 把导入 JSON 中的技能标识（slug 或 id）解析成后端使用的 skill id。
 * 目标环境提供技能列表时：优先按 slug 匹配，兼容旧版导出里的 id；未命中项记入错误。
 * 未提供技能列表时（如单元测试）原样透传，交给后端做存在性校验。
 */
const resolveSkillTokens = (
  tokens: string[],
  field: string,
  skills: Skill[] | undefined,
  errors: string[],
): string[] => {
  if (!skills) return tokens;

  const bySlug = new Map<string, string>();
  const byId = new Map<string, string>();
  for (const skill of skills) {
    if (!skill?.id) continue;
    byId.set(skill.id, skill.id);
    if (skill.slug) bySlug.set(skill.slug, skill.id);
  }

  const resolved: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    const skillId = bySlug.get(token) || byId.get(token);
    if (!skillId) {
      errors.push(`${field} 中存在未知技能：${token}（请先在技能管理中创建或同步）`);
      continue;
    }
    if (!seen.has(skillId)) {
      seen.add(skillId);
      resolved.push(skillId);
    }
  }
  return resolved;
};

const parsePromptTemplateRef = (
  value: unknown,
  errors: string[],
): CreateAgentPayload['promptTemplateRef'] | undefined => {
  if (value === undefined || value === null) return undefined;
  if (!isPlainObject(value)) {
    errors.push('promptTemplateRef 必须是包含 scene / role 的对象');
    return undefined;
  }

  const scene = isNonEmptyString(value.scene) ? value.scene.trim() : '';
  const role = isNonEmptyString(value.role) ? value.role.trim() : '';
  if (!scene || !role) {
    errors.push('promptTemplateRef 需要非空的 scene / role');
    return undefined;
  }
  return { scene, role };
};

export interface ValidateAgentJsonOptions {
  /** 可选：用于校验角色是否存在、层级是否匹配。 */
  roles?: AgentBusinessRole[];
  /** 可选：目标环境技能列表，用于把导出 JSON 中的 skill slug 解析回 skill id。 */
  skills?: Skill[];
}

export type AgentJsonValidationResult =
  | { ok: true; payload: CreateAgentPayload }
  | { ok: false; errors: string[] };

/**
 * 解析并校验 Bot JSON。
 *
 * - 自动忽略敏感/环境相关字段（apiKeyId / assistantTemplate* 等）。
 * - projectId / personality / learningAbility / config 统一忽略，创建时使用后端默认值。
 * - skills / defaultActiveSkillIds 支持 slug 或 id，存在技能列表时统一解析为 id。
 * - 没有绑定渠道（model.providerId）时强制 isActive=false。
 * - 必填：name、roleId、model（id / name / provider / model）。
 */
export const parseAgentJson = (
  text: string,
  options: ValidateAgentJsonOptions = {},
): AgentJsonValidationResult => {
  const errors: string[] = [];
  const rawText = String(text || '').trim();

  if (!rawText) {
    return { ok: false, errors: ['请先粘贴或上传 Bot JSON 配置'] };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch (error) {
    const message = error instanceof Error ? error.message : '无法解析 JSON';
    return { ok: false, errors: [`JSON 格式错误：${message}`] };
  }

  if (!isPlainObject(raw)) {
    return { ok: false, errors: ['JSON 根节点必须是对象'] };
  }

  const name = isNonEmptyString(raw.name) ? raw.name.trim() : '';
  if (!name) errors.push('缺少必填字段 name（Bot 名称）');

  const roleId = isNonEmptyString(raw.roleId) ? raw.roleId.trim() : '';
  if (!roleId) errors.push('缺少必填字段 roleId（角色 ID）');

  let tier: AgentTier | undefined;
  if (raw.tier !== undefined && raw.tier !== null) {
    if (typeof raw.tier === 'string' && AGENT_TIER_VALUES.includes(raw.tier as AgentTier)) {
      tier = raw.tier as AgentTier;
    } else {
      errors.push('tier 必须是 core_kernel / manager / executor / intern 之一');
    }
  }

  // 角色 / 层级一致性校验（与后端 createAgent 的 resolveAgentTierOrThrow 对齐）。
  if (options.roles?.length && roleId) {
    const role = options.roles.find((item) => item.id === roleId);
    if (!role) {
      errors.push(`角色不存在：${roleId}（请先在角色管理中创建）`);
    } else if (tier && role.tier && normalizeTier(role.tier) !== tier) {
      errors.push(
        `tier（${getTierLabel(tier)}）与角色「${role.name}」默认层级（${getTierLabel(role.tier)}）不一致`,
      );
    }
  }

  const model = parseModel(raw.model, errors);

  const capabilities = readStringArray(raw.capabilities, 'capabilities', errors);
  const tools = readStringArray(raw.tools, 'tools', errors);
  const skills = resolveSkillTokens(
    readStringArray(raw.skills, 'skills', errors),
    'skills',
    options.skills,
    errors,
  );
  const defaultActiveSkillIds = resolveSkillTokens(
    readStringArray(raw.defaultActiveSkillIds, 'defaultActiveSkillIds', errors),
    'defaultActiveSkillIds',
    options.skills,
    errors,
  );
  const permissions = readStringArray(raw.permissions, 'permissions', errors);

  let systemPrompt = '';
  if (raw.systemPrompt !== undefined && raw.systemPrompt !== null) {
    if (typeof raw.systemPrompt !== 'string') {
      errors.push('systemPrompt 必须是字符串');
    } else {
      systemPrompt = raw.systemPrompt;
    }
  }

  let isActive = true;
  if (raw.isActive !== undefined && raw.isActive !== null) {
    if (typeof raw.isActive !== 'boolean') {
      errors.push('isActive 必须是布尔值');
    } else {
      isActive = raw.isActive;
    }
  }

  // 模型能力不健全（未设置渠道）时不允许处于活跃状态；导出 JSON 本身不含渠道，
  // 因此导入创建的 Bot 默认停用，需在编辑页补齐渠道后再启用。
  if (!model?.providerId) {
    isActive = false;
  }

  // projectId / personality / learningAbility / config 按产品约定不参与导入，
  // 保持后端 createAgent 的默认值（全局 Bot + 默认人格 / 学习能力 / 空 config）。
  const promptTemplateRef = parsePromptTemplateRef(raw.promptTemplateRef, errors);

  if (errors.length > 0 || !model) {
    return { ok: false, errors: errors.length > 0 ? errors : ['Bot JSON 校验失败'] };
  }

  const payload = {
    name,
    roleId,
    ...(tier ? { tier } : {}),
    model,
    capabilities,
    systemPrompt,
    isActive,
    tools,
    skills,
    defaultActiveSkillIds,
    permissions,
    ...(promptTemplateRef ? { promptTemplateRef } : {}),
  } as unknown as CreateAgentPayload;

  return { ok: true, payload };
};
