export interface ParsedToolIdentity {
  provider: string;
  namespace: string;
  toolkit: string;
  toolkitId: string;
  resource: string;
  action: string;
}

export function inferProviderFromToolId(toolId: string): string {
  return parseToolIdentity(toolId).provider;
}

/**
 * 四段式工具身份解析：`{provider}.{namespace}.{toolkit}.{action}`。
 * 已删除 `executionChannel` 段（原五段式 `mcp`/`internal` 为历史误标，实际执行均为内部 handler 直连）。
 */
export function parseToolIdentity(toolId: string): ParsedToolIdentity {
  const parts = String(toolId || '').split('.').filter(Boolean);
  if (!parts.length) {
    return {
      provider: 'builtin',
      namespace: 'other',
      toolkit: 'generic',
      toolkitId: 'builtin.other.generic',
      resource: 'generic',
      action: 'execute',
    };
  }

  const provider = parts[0] === 'composio' ? 'composio' : parts[0] === 'mcp' ? 'mcp' : 'builtin';
  const namespace = parts[1] || 'other';
  const toolkit = parts[2] || 'generic';
  const action = parts.slice(3).join('.') || 'execute';
  return {
    provider,
    namespace,
    toolkit,
    toolkitId: `${provider}.${namespace}.${toolkit}`,
    resource: toolkit,
    action,
  };
}

export function inferNamespaceFromToolId(toolId: string): string {
  return parseToolIdentity(toolId).namespace;
}

export function inferToolkitFromToolId(toolId: string): string {
  return parseToolIdentity(toolId).toolkit;
}

export function inferToolkitIdFromToolId(toolId: string): string {
  return parseToolIdentity(toolId).toolkitId;
}

export function inferResourceAndAction(toolId: string): { resource: string; action: string } {
  const parsed = parseToolIdentity(toolId);
  return { resource: parsed.resource, action: parsed.action };
}

export function getToolkitDisplayName(toolkit: string): string {
  return toolkit
    .split('-')
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');
}

export function buildBuiltinToolMetadata(toolData: {
  id: string;
  category: string;
  implementation?: { parameters?: Record<string, unknown> };
}) {
  const canonicalId = toolData.id;
  const identity = parseToolIdentity(canonicalId);
  const provider = identity.provider;
  const namespace = identity.namespace;
  const { resource, action } = inferResourceAndAction(canonicalId);
  return {
    canonicalId,
    provider,
    toolkitId: identity.toolkitId,
    namespace,
    resource,
    action,
    capabilitySet: [toolData.category.toLowerCase().replace(/\s+/g, '_')],
    tags: [namespace, provider, identity.toolkit],
    status: 'active' as const,
    deprecated: false,
    aliases: canonicalId === toolData.id ? [] : [toolData.id],
    inputSchema: toolData.implementation?.parameters || {},
    outputSchema: {},
  };
}

export function inferToolkitAuthStrategy(provider: string, namespace: string, toolkit?: string): 'oauth2' | 'apiKey' | 'none' {
  if (provider === 'composio' && ['gmail', 'slack', 'github'].includes(toolkit || namespace)) return 'oauth2';
  if (provider === 'builtin') return 'none';
  return 'apiKey';
}

/**
 * 系统管理类工具：`builtin.agent.*`（bot/model/skill/role 读写）与 `builtin.system.*`（audit/tool）。
 * 用于 intern 层级 agent 的执行拦截。
 */
export function isSystemManagementTool(toolId: string): boolean {
  const normalized = String(toolId || '').trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return normalized.startsWith('builtin.agent.') || normalized.startsWith('builtin.system.');
}

export function normalizeStringArray(items?: unknown[]): string[] {
  return Array.from(
    new Set(
      (Array.isArray(items) ? items : [])
        .map((item) => String(item || '').trim())
        .filter(Boolean),
    ),
  );
}
