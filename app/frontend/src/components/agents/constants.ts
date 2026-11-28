import type { AgentTier } from '../../services/agentService';
import type { TierFilter } from './types';

export const TIER_LABEL_MAP: Record<AgentTier, string> = {
  core_kernel: '高管层',
  manager: '经理层',
  executor: '执行层',
  intern: '实习生',
};

export const TIER_FILTER_OPTIONS: Array<{ value: TierFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'core_kernel', label: '高管层' },
  { value: 'manager', label: '经理层' },
  { value: 'executor', label: '执行层' },
  { value: 'intern', label: '实习生' },
];

export const TIER_BADGE_CLASS_MAP: Record<AgentTier, string> = {
  core_kernel: 'bg-indigo-100 text-indigo-800',
  manager: 'bg-blue-100 text-blue-800',
  executor: 'bg-slate-100 text-slate-800',
  intern: 'bg-amber-100 text-amber-800',
};

export const NAMESPACE_DISPLAY_MAP: Record<string, string> = {
  builtin: 'builtin',
  composio: 'composio',
  'data-gathering': '信息检索',
  meeting: '会议',
  agent: 'Agent 管理',
  work: '工作协作',
  system: '系统',
  communication: '通讯工具',
  project: '项目',
  other: '其他',
};

export const POSITION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'management', label: '管理层' },
  { value: 'product', label: '产品' },
  { value: 'engineering', label: '研发' },
  { value: 'design', label: '设计' },
  { value: 'operations', label: '运营' },
  { value: 'marketing', label: '市场' },
  { value: 'hr_admin', label: '人事行政' },
  { value: 'finance', label: '财务' },
];
