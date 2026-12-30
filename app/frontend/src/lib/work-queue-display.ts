import type {
  WorkItem,
  WorkItemHistoryEntry,
  WorkItemStatus,
} from '../services/workQueueService';

export const STATUS_LABELS: Record<WorkItemStatus, string> = {
  pending: '待处理',
  'in-progress': '执行中',
  'bot-completed': 'Bot完成',
  'awaiting-review': '待验收',
  done: '已完成',
  cancelled: '已归档',
};

export const RESOLUTION_LABELS: Record<'accepted' | 'rejected', string> = {
  accepted: '已验收',
  rejected: '已驳回',
};

export const ACTION_LABELS: Record<string, string> = {
  created: '创建',
  claimed: '领取',
  assigned: '指派',
  run: '执行',
  handoff: '交接',
  submitted: '提交验收',
  'bot-completed': 'Bot 完成',
  accepted: '验收通过',
  rejected: '驳回',
  continued: '继续',
  blocked: '阻塞',
  unblocked: '解除阻塞',
  cancelled: '归档',
  'stalled-reassign': '停滞重派',
};

export const PRIORITY_LABELS: Record<string, string> = {
  low: '低',
  medium: '中',
  high: '高',
};

export const SESSION_STATUS_LABELS: Record<string, string> = {
  active: '执行中',
  completed: '已结束',
};

/** 仅 pending / in-progress 允许编辑（REQ-0277）。 */
export const EDITABLE_STATUSES: WorkItemStatus[] = ['pending', 'in-progress'];

export function isEditableStatus(status: WorkItemStatus): boolean {
  return EDITABLE_STATUSES.includes(status);
}

/**
 * 老数据兼容：history 缺少 status 时，按明确 action 推断操作后状态（REQ-0263）。
 * assigned / handoff / blocked / unblocked 等不改变进度状态的动作无法仅凭 action 推断，返回 null。
 */
export function historyStatusOf(h: WorkItemHistoryEntry): WorkItemStatus | null {
  if (h.status) return h.status;
  switch (h.action) {
    case 'created':
    case 'stalled-reassign':
      return 'pending';
    case 'claimed':
    case 'run':
    case 'continued':
      return 'in-progress';
    case 'submitted':
      return 'awaiting-review';
    case 'bot-completed':
      return 'bot-completed';
    case 'accepted':
    case 'rejected':
      return 'done';
    case 'cancelled':
      return 'cancelled';
    default:
      return null;
  }
}

export type StatusBadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'violet' | 'muted';

export function statusVariant(status: WorkItemStatus): StatusBadgeVariant {
  switch (status) {
    case 'done':
      return 'success';
    case 'awaiting-review':
      return 'violet';
    case 'bot-completed':
      return 'warning';
    case 'in-progress':
      return 'info';
    case 'cancelled':
      return 'muted';
    default:
      return 'neutral';
  }
}

/**
 * 当前状态展示文案（REQ-0277）：done 终态按 resolution 合并为单一状态
 * （accepted→已验收、rejected→已驳回），不再与「已完成」双徽标并列。
 */
export function statusText(item: Pick<WorkItem, 'status' | 'resolution'>): string {
  if (item.status === 'done' && item.resolution) {
    return RESOLUTION_LABELS[item.resolution];
  }
  return STATUS_LABELS[item.status];
}

export function statusBadgeVariant(item: Pick<WorkItem, 'status' | 'resolution'>): StatusBadgeVariant {
  if (item.status === 'done' && item.resolution) {
    return item.resolution === 'accepted' ? 'success' : 'error';
  }
  return statusVariant(item.status);
}

export function priorityVariant(priority?: string): StatusBadgeVariant {
  switch (priority) {
    case 'high':
      return 'error';
    case 'medium':
      return 'warning';
    case 'low':
      return 'neutral';
    default:
      return 'neutral';
  }
}

/** 截止时间距今 < 1 小时 → 红色警示（红边框 + 红半透明背景） */
export function isDueSoon(dueAt?: string): boolean {
  if (!dueAt) return false;
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return false;
  return due - Date.now() < 60 * 60 * 1000;
}

/** 已过期（截止时间 < 现在） */
export function isOverdue(dueAt?: string): boolean {
  if (!dueAt) return false;
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return false;
  return due - Date.now() < 0;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 本地可读时间 YYYY-MM-DD HH:mm（精确到分钟） */
export function formatDateTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 截止倒计时：剩余 / 已过期 的相对时长。 */
export function formatDueCountdown(dueAt?: string): string {
  if (!dueAt) return '';
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return '';
  const diff = due - Date.now();
  const abs = Math.abs(diff);
  const totalMin = Math.floor(abs / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${mins}m`);
  return diff < 0 ? `已过期 ${parts.join(' ')}` : `剩余 ${parts.join(' ')}`;
}

/** ISO → datetime-local 本地值 YYYY-MM-DDTHH:mm */
export function toDatetimeLocal(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** datetime-local 值 → ISO 字符串 */
export function datetimeLocalToISO(value: string): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

export function currentUserId(): string {
  try {
    const raw = localStorage.getItem('current_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      return String(parsed?.id || parsed?.name || 'me');
    }
  } catch {
    /* ignore */
  }
  return 'me';
}
