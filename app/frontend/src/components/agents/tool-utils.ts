import type { Tool } from '../../types';

export const NAMESPACE_OPTIONS = [
  { value: 'data-gathering', label: '信息检索' },
  { value: 'meeting', label: '会议' },
  { value: 'agent', label: 'Agent 管理' },
  { value: 'work', label: '工作协作' },
  { value: 'system', label: '系统' },
  { value: 'communication', label: '通讯工具' },
  { value: 'project', label: '项目' },
  { value: 'other', label: '其他' },
] as const;

const NAMESPACE_ALIAS_MAP: Record<string, string> = {
  'data-gathering': 'data-gathering',
  '信息检索': 'data-gathering',
  meeting: 'meeting',
  '会议': 'meeting',
  agent: 'agent',
  'agent管理': 'agent',
  work: 'work',
  '工作协作': 'work',
  system: 'system',
  '系统': 'system',
  communication: 'communication',
  '通讯工具': 'communication',
  project: 'project',
  '项目': 'project',
  other: 'other',
  '其他': 'other',
  // 旧命名兼容（迁移期）
  'sys-mg': 'system',
  '系统管理': 'system',
  'web-retrieval': 'data-gathering',
  'web信息检索收集': 'data-gathering',
  'web信息检索搜集': 'data-gathering',
  'web information retrieval': 'data-gathering',
  'data-analysis': 'data-gathering',
  '数据分析': 'data-gathering',
};

const NAMESPACE_LABEL_MAP = NAMESPACE_OPTIONS.reduce<Record<string, string>>((acc, item) => {
  acc[item.value] = item.label;
  return acc;
}, {});

export const getToolKey = (tool?: Partial<Tool> | null): string => {
  return String(tool?.toolId || tool?.id || '').trim();
};

export const getToolProvider = (tool?: Partial<Tool> | null): string => {
  return String(tool?.provider || '').trim();
};

export const normalizeNamespace = (namespace?: string): string => {
  const raw = String(namespace || '').trim();
  if (!raw) return '';
  return NAMESPACE_ALIAS_MAP[raw] || NAMESPACE_ALIAS_MAP[raw.toLowerCase()] || raw;
};

export const getNamespaceLabel = (namespace?: string): string => {
  const normalized = normalizeNamespace(namespace);
  return NAMESPACE_LABEL_MAP[normalized] || normalized || '—';
};
