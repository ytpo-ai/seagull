import type { Agent, AIModel } from '../../types';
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

/** 构造可导出的 Bot 配置对象（不含渠道 / API Key / 专属助理模版等字段）。 */
export const buildAgentExport = (agent: Agent): Record<string, unknown> => {
  const payload: Record<string, unknown> = {
    name: agent.name,
    roleId: agent.roleId,
    tier: agent.tier,
    model: sanitizeModel(agent.model),
    capabilities: agent.capabilities || [],
    systemPrompt: agent.systemPrompt || '',
    isActive: agent.isActive,
    tools: agent.tools || [],
    skills: agent.skills || [],
    defaultActiveSkillIds: agent.defaultActiveSkillIds || [],
    permissions: agent.permissions || [],
    personality: agent.personality,
    learningAbility: agent.learningAbility,
    config: agent.config || {},
  };

  if (agent.promptTemplateRef?.scene && agent.promptTemplateRef?.role) {
    payload.promptTemplateRef = {
      scene: agent.promptTemplateRef.scene,
      role: agent.promptTemplateRef.role,
    };
  }

  // projectId 属于组织归属信息（非敏感），保留以便复制到同实例的其他 Bot。
  if (agent.projectId) {
    payload.projectId = agent.projectId;
  }

  return payload;
};

export const buildAgentJsonText = (agent: Agent): string =>
  JSON.stringify(buildAgentExport(agent), null, 2);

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
    ...(reasoning ? { reasoning } : {}),
  };
};

const parsePersonality = (
  value: unknown,
  errors: string[],
): CreateAgentPayload['personality'] | undefined => {
  if (value === undefined || value === null) return undefined;
  if (!isPlainObject(value)) {
    errors.push('personality 必须是对象');
    return undefined;
  }

  const result: Record<string, number> = {};
  (['workEthic', 'creativity', 'leadership', 'teamwork'] as const).forEach((key) => {
    const item = value[key];
    if (item === undefined) return;
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      errors.push(`personality.${key} 必须是数字`);
      return;
    }
    result[key] = item;
  });

  return Object.keys(result).length > 0
    ? (result as unknown as CreateAgentPayload['personality'])
    : undefined;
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
}

export type AgentJsonValidationResult =
  | { ok: true; payload: CreateAgentPayload }
  | { ok: false; errors: string[] };

/**
 * 解析并校验 Bot JSON。
 *
 * - 自动忽略敏感/环境相关字段（apiKeyId / assistantTemplate* / model.providerId 等）。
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
  const skills = readStringArray(raw.skills, 'skills', errors);
  const defaultActiveSkillIds = readStringArray(
    raw.defaultActiveSkillIds,
    'defaultActiveSkillIds',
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

  let config: Record<string, unknown> = {};
  if (raw.config !== undefined && raw.config !== null) {
    if (!isPlainObject(raw.config)) {
      errors.push('config 必须是 JSON 对象');
    } else {
      config = raw.config;
    }
  }

  let projectId = '';
  if (raw.projectId !== undefined && raw.projectId !== null) {
    if (typeof raw.projectId !== 'string') {
      errors.push('projectId 必须是字符串');
    } else {
      projectId = raw.projectId.trim();
    }
  }

  const personality = parsePersonality(raw.personality, errors);
  const learningAbility = readOptionalNumber(raw.learningAbility, 'learningAbility', errors);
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
    ...(personality ? { personality } : {}),
    ...(learningAbility !== undefined ? { learningAbility } : {}),
    ...(projectId ? { projectId } : {}),
    config,
    ...(promptTemplateRef ? { promptTemplateRef } : {}),
  } as unknown as CreateAgentPayload;

  return { ok: true, payload };
};
