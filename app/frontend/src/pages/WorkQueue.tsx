import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from 'react-query';
import { queryKeys, invalidate } from '../lib/queryKeys';
import { ChevronDownIcon, ChevronRightIcon, EllipsisHorizontalIcon } from '@heroicons/react/24/outline';
import { Badge, Button, ConfirmDialog, Input, MarkdownEditor, MarkdownPreview, Select, Sheet, Textarea } from '../components/ui';
import {
  workQueueService,
  WorkItem,
  WorkItemHistoryEntry,
  WorkItemStatus,
  WorkItemType,
  TaskSession,
} from '../services/workQueueService';
import projectService from '../services/projectService';
import { employeeService, EmployeeType } from '../services/employeeService';
import { connectorService, type VisibleBotInfo } from '../services/connectorService';
import { agentService } from '../services/agentService';
import { skillService } from '../services/skillService';
import type { Project } from '../types';
import type { Employee } from '../services/employeeService';
import type { Skill } from '../types';

const STATUS_LABELS: Record<WorkItemStatus, string> = {
  pending: '待处理',
  'in-progress': '执行中',
  'bot-completed': 'Bot完成',
  'awaiting-review': '待验收',
  done: '已完成',
  cancelled: '已取消',
};

const RESOLUTION_LABELS: Record<'accepted' | 'rejected', string> = {
  accepted: '已验收',
  rejected: '已驳回',
};

const TYPE_LABELS: Record<WorkItemType, string> = {
  requirement: '需求',
  task: '任务',
};

const ACTION_LABELS: Record<string, string> = {
  created: '创建',
  claimed: '领取',
  assigned: '指派',
  handoff: '交接',
  submitted: '提交验收',
  'bot-completed': 'Bot 完成',
  accepted: '验收通过',
  rejected: '驳回',
  continued: '继续',
  blocked: '阻塞',
  unblocked: '解除阻塞',
  cancelled: '取消',
  'stalled-reassign': '停滞重派',
};

const PRIORITY_LABELS: Record<string, string> = {
  low: '低',
  medium: '中',
  high: '高',
};

/**
 * 老数据兼容：history 缺少 status 时，按明确 action 推断操作后状态（REQ-0263）。
 * assigned / handoff / blocked / unblocked 等不改变进度状态的动作无法仅凭 action 推断，返回 null。
 */
function historyStatusOf(h: WorkItemHistoryEntry): WorkItemStatus | null {
  if (h.status) return h.status;
  switch (h.action) {
    case 'created':
    case 'stalled-reassign':
      return 'pending';
    case 'claimed':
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

type StatusBadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'violet' | 'muted';
function statusVariant(status: WorkItemStatus): StatusBadgeVariant {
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

function priorityVariant(priority?: string): StatusBadgeVariant {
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
function isDueSoon(dueAt?: string): boolean {
  if (!dueAt) return false;
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return false;
  return due - Date.now() < 60 * 60 * 1000;
}

/** 已过期（截止时间 < 现在） */
function isOverdue(dueAt?: string): boolean {
  if (!dueAt) return false;
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return false;
  return due - Date.now() < 0;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 本地可读时间 YYYY-MM-DD HH:mm（精确到分钟） */
function formatDateTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 截止倒计时：剩余 / 已过期 的相对时长。 */
function formatDueCountdown(dueAt?: string): string {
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
function toDatetimeLocal(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** datetime-local 值 → ISO 字符串 */
function datetimeLocalToISO(value: string): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function currentUserId(): string {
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

// ==================== 看板 ====================

interface BoardColumnDef {
  key: string;
  title: string;
  filter: () => { unassigned?: boolean; status?: WorkItemStatus };
}

const BOARD_COLUMNS: BoardColumnDef[] = [
  { key: 'pool', title: '任务池', filter: () => ({ unassigned: true }) },
  { key: 'pending', title: '待处理', filter: () => ({ status: 'pending', unassigned: false }) },
  { key: 'in-progress', title: '执行中', filter: () => ({ status: 'in-progress' }) },
  { key: 'bot-completed', title: 'Bot完成', filter: () => ({ status: 'bot-completed' }) },
  { key: 'awaiting-review', title: '待验收', filter: () => ({ status: 'awaiting-review' }) },
  { key: 'done', title: '已完成', filter: () => ({ status: 'done' }) },
];

const BoardCard: React.FC<{
  item: WorkItem;
  nameOf: (id?: string | null) => string;
  nameOfBot: (id?: string | null) => string;
  nameOfProject: (id?: string | null) => string;
  nameOfSkill: (id?: string | null) => string;
  onDetail: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReview: () => void;
  onBlock: () => void;
  onBreakdown: () => void;
  onAction: (fn: () => Promise<unknown>) => void;
}> = ({ item, nameOf, nameOfBot, nameOfProject, nameOfSkill, onDetail, onEdit, onDelete, onReview, onBlock, onBreakdown, onAction }) => {
  const me = currentUserId();
  const isAssignee = !!item.assignee && item.assignee === me;
  const isExecutor = !!item.executorId && item.executorId === me;
  const danger = item.isBlocked || isDueSoon(item.dueAt) || isOverdue(item.dueAt);
  const tags = item.tags || [];
  const skills = item.skills || [];

  const moreItems: Array<{ label: string; danger?: boolean; onClick: () => void }> = [];
  if (item.type === 'requirement' && item.status !== 'done' && item.status !== 'cancelled') {
    moreItems.push({ label: '拆解', onClick: onBreakdown });
  }
  if (!item.isBlocked && item.status !== 'done' && item.status !== 'cancelled') {
    moreItems.push({ label: '阻塞', onClick: onBlock });
  }
  if (item.status !== 'done' && item.status !== 'cancelled') {
    moreItems.push({ label: '删除', danger: true, onClick: onDelete });
  }

  return (
    <div className={`rounded-lg border p-3 ${danger ? 'border-destructive bg-destructive/10' : 'border-border bg-card'}`}>
      {/* header：工作分类 + 优先级 + 过期倒计时 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge variant="neutral">{TYPE_LABELS[item.type]}</Badge>
          {item.number && (
            <span className="font-mono text-xs text-muted-foreground" title="任务编号">
              {item.number}
            </span>
          )}
          {item.priority && (
            <Badge variant={priorityVariant(item.priority)}>{PRIORITY_LABELS[item.priority] || item.priority}</Badge>
          )}
          {item.isBlocked && <Badge variant="error">阻塞</Badge>}
          {item.status === 'done' && item.resolution && (
            <Badge variant={item.resolution === 'accepted' ? 'success' : 'error'}>
              {RESOLUTION_LABELS[item.resolution]}
            </Badge>
          )}
        </div>
        {item.dueAt && (
          <span
            className={`shrink-0 text-xs ${
              isOverdue(item.dueAt)
                ? 'text-destructive font-medium'
                : isDueSoon(item.dueAt)
                  ? 'text-warning'
                  : 'text-muted-foreground'
            }`}
          >
            {formatDueCountdown(item.dueAt)}
          </span>
        )}
      </div>

      {/* 内容区：标题 + 项目 + 负责人 + 执行Bot + 标签 + 技能 */}
      <button
        type="button"
        onClick={onDetail}
        className="mt-2 w-full text-left text-sm font-medium text-foreground hover:text-primary hover:underline line-clamp-2 cursor-pointer"
        title="查看详情"
      >
        {item.title}
      </button>
      <div className="mt-2 space-y-1 text-xs">
        <div className="flex gap-1.5">
          <span className="shrink-0 text-muted-foreground">项目</span>
          <span className="truncate text-foreground">{nameOfProject(item.projectId) || '未指定'}</span>
        </div>
        <div className="flex gap-1.5">
          <span className="shrink-0 text-muted-foreground">负责人</span>
          <span className="truncate text-foreground">{nameOf(item.assignee) || '未分配'}</span>
        </div>
        <div className="flex gap-1.5">
          <span className="shrink-0 text-muted-foreground">执行Bot</span>
          <span className="truncate text-foreground">{nameOfBot(item.executorId) || '未分配'}</span>
        </div>
      </div>
      {tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {tags.map((t) => (
            <span key={t} className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">
              {t}
            </span>
          ))}
        </div>
      )}
      {skills.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {skills.map((sid) => (
            <span key={sid} className="text-xs px-2 py-0.5 rounded bg-primary/10 text-primary">
              {nameOfSkill(sid) || sid}
            </span>
          ))}
        </div>
      )}

      {/* footer：创建时间 + 操作按钮 */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2">
        <span className="text-[11px] text-muted-foreground">{formatDateTime(item.createdAt)}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {item.status !== 'cancelled' && (
            <Button variant="secondary" size="sm" onClick={onEdit}>
              编辑
            </Button>
          )}
          {item.status === 'awaiting-review' && isAssignee && (
            <Button variant="primary" size="sm" onClick={onReview}>
              验收
            </Button>
          )}
          {item.status === 'bot-completed' && isExecutor && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onAction(() => workQueueService.submit(item.id, me))}
            >
              提交
            </Button>
          )}
          {item.isBlocked && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onAction(() => workQueueService.unblock(item.id, me))}
            >
              解阻
            </Button>
          )}
          <MoreActionsMenu items={moreItems} />
        </div>
      </div>
    </div>
  );
};

const BoardColumn: React.FC<{
  column: BoardColumnDef;
  search: string;
  projectId?: string;
  type?: WorkItemType;
  nameOf: (id?: string | null) => string;
  nameOfBot: (id?: string | null) => string;
  nameOfProject: (id?: string | null) => string;
  nameOfSkill: (id?: string | null) => string;
  onDetail: (item: WorkItem) => void;
  onEdit: (item: WorkItem) => void;
  onDelete: (item: WorkItem) => void;
  onReview: (item: WorkItem) => void;
  onBlock: (item: WorkItem) => void;
  onBreakdown: (item: WorkItem) => void;
  onAction: (fn: () => Promise<unknown>) => void;
}> = ({ column, search, projectId, type, nameOf, nameOfBot, nameOfProject, nameOfSkill, onDetail, onEdit, onDelete, onReview, onBlock, onBreakdown, onAction }) => {
  const [pageSize, setPageSize] = useState(20);
  const [collapseOverride, setCollapseOverride] = useState<boolean | null>(null);
  const query = useQuery(
    queryKeys.workQueue.board([column.key, search, projectId, type, pageSize]),
    () => workQueueService.list({ ...column.filter(), projectId: projectId || undefined, type: type || undefined, search: search || undefined, page: 1, pageSize }),
    { keepPreviousData: true },
  );
  const items = query.data?.items || [];
  const total = query.data?.total || 0;
  // 空列默认折叠；用户手动切换后以手动为准
  const collapsed = collapseOverride ?? total === 0;

  return (
    <div className={`shrink-0 flex flex-col max-h-[70vh] transition-[width] duration-200 ${collapsed ? 'w-[calc(20rem/3)]' : 'w-80'}`}>
      <div className="flex items-center justify-between gap-1 mb-2">
        <button
          type="button"
          onClick={() => setCollapseOverride(collapsed ? false : true)}
          className="flex items-center gap-1 min-w-0 text-sm font-medium text-foreground cursor-pointer"
          title={collapsed ? '展开列' : '折叠列'}
        >
          {collapsed ? (
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronDownIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">{column.title}</span>
        </button>
        <span className="text-xs text-muted-foreground shrink-0">{total}</span>
      </div>
      {!collapsed && (
        <>
          <div className="space-y-2 overflow-y-auto flex-1 pr-1">
            {query.isLoading ? (
              <p className="text-xs text-muted-foreground">加载中…</p>
            ) : items.length === 0 ? (
              <p className="text-xs text-muted-foreground">空</p>
            ) : (
              items.map((item) => (
                <BoardCard
                  key={item.id}
                  item={item}
                  nameOf={nameOf}
                  nameOfBot={nameOfBot}
                  nameOfProject={nameOfProject}
                  nameOfSkill={nameOfSkill}
                  onDetail={() => onDetail(item)}
                  onEdit={() => onEdit(item)}
                  onDelete={() => onDelete(item)}
                  onReview={() => onReview(item)}
                  onBlock={() => onBlock(item)}
                  onBreakdown={() => onBreakdown(item)}
                  onAction={onAction}
                />
              ))
            )}
          </div>
          {items.length < total && (
            <button
              type="button"
              onClick={() => setPageSize((n) => n + 20)}
              className="text-xs text-primary hover:underline mt-2 self-start cursor-pointer"
            >
              更多
            </button>
          )}
        </>
      )}
    </div>
  );
};

const WorkQueue: React.FC = () => {
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState<WorkItemType | ''>('');
  const [statusFilter, setStatusFilter] = useState<WorkItemStatus | ''>('');
  const [projectFilter, setProjectFilter] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'board' | 'list'>('board');
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(new Set());
  const [showColMenu, setShowColMenu] = useState(false);
  const [sortBy, setSortBy] = useState<'createdAt' | 'updatedAt'>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [showCreate, setShowCreate] = useState(false);
  const [createParentId, setCreateParentId] = useState<string | null>(null);
  const [createParentProjectId, setCreateParentProjectId] = useState('');
  const [error, setError] = useState('');
  const [detailItem, setDetailItem] = useState<WorkItem | null>(null);
  const [editItem, setEditItem] = useState<WorkItem | null>(null);
  const [reviewItem, setReviewItem] = useState<WorkItem | null>(null);
  const [reasonAction, setReasonAction] = useState<{ item: WorkItem } | null>(null);
  const [deleteItem, setDeleteItem] = useState<WorkItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const listQuery = useQuery(
    queryKeys.workQueue.list({ typeFilter, statusFilter, projectFilter, search, sortBy, sortDir, page, pageSize }),
    () =>
      workQueueService.list({
        type: typeFilter || undefined,
        status: statusFilter || undefined,
        projectId: projectFilter || undefined,
        search: search || undefined,
        sortBy,
        sortDir,
        page,
        pageSize,
      }),
    { keepPreviousData: true, enabled: view === 'list' },
  );
  const items = listQuery.data?.items || [];
  const total = listQuery.data?.total || 0;
  const loading = listQuery.isLoading;

  // 筛选/搜索/排序变化时回到第一页
  useEffect(() => {
    setPage(1);
  }, [typeFilter, statusFilter, projectFilter, search, sortBy, sortDir]);

  const employeeQuery = useQuery(queryKeys.employees.human, () =>
    employeeService.getEmployeesByOrganization({ type: EmployeeType.HUMAN }),
  );
  const agentQuery = useQuery(queryKeys.agents.all, () => agentService.getAgents());
  const projectQuery = useQuery(queryKeys.projects.all, () => projectService.getProjects());
  const skillQuery = useQuery(queryKeys.skills.all, () => skillService.getSkills());

  const employeeNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employeeQuery.data || []) {
      if (emp.id) map.set(emp.id, emp.name || emp.email || emp.id);
    }
    return map;
  }, [employeeQuery.data]);

  const agentNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const agent of agentQuery.data || []) {
      if (agent.id) map.set(agent.id, agent.name || agent.id);
    }
    return map;
  }, [agentQuery.data]);

  const projectNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projectQuery.data || []) {
      if (p.id) map.set(p.id, p.name || p.id);
    }
    return map;
  }, [projectQuery.data]);

  const skillNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of skillQuery.data || []) {
      if (s.id) map.set(s.id, s.name || s.slug || s.id);
    }
    return map;
  }, [skillQuery.data]);

  const nameOf = useCallback(
    (employeeId?: string | null) => (employeeId ? employeeNames.get(employeeId) || employeeId : ''),
    [employeeNames],
  );

  const nameOfBot = useCallback(
    (executorId?: string | null) => (executorId ? agentNames.get(executorId) || executorId : ''),
    [agentNames],
  );

  const nameOfProject = useCallback(
    (projectId?: string | null) => (projectId ? projectNames.get(projectId) || projectId : ''),
    [projectNames],
  );

  const nameOfSkill = useCallback(
    (skillId?: string | null) => (skillId ? skillNames.get(skillId) || skillId : ''),
    [skillNames],
  );

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        await invalidate.workQueue(queryClient);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [queryClient],
  );

  const openDetail = useCallback((item: WorkItem) => {
    setDetailItem(item);
  }, []);

  const openDelete = useCallback((item: WorkItem) => {
    setDeleteItem(item);
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!deleteItem) return;
    setDeleteLoading(true);
    try {
      await workQueueService.cancel(deleteItem.id, currentUserId());
      await invalidate.workQueue(queryClient);
      setDeleteItem(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleteLoading(false);
    }
  }, [deleteItem, queryClient]);

  const statusOptions = Object.keys(STATUS_LABELS) as WorkItemStatus[];
  const typeOptions = useMemo(() => Object.keys(TYPE_LABELS) as WorkItemType[], []);

  const visibleColumns = BOARD_COLUMNS.filter((c) => !hiddenColumns.has(c.key));
  const toggleColumn = (key: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="p-6 mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">工作</h1>
          <p className="text-sm text-muted-foreground">需求 → 任务 → 验收（完成 = 负责人接受）</p>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={() => {
            setCreateParentId(null);
            setCreateParentProjectId('');
            setShowCreate(true);
          }}
        >
          新建
        </Button>
      </div>

      {/* 共享工具条：搜索 + 项目 + 类型（列表/看板共用） */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="w-1/2 min-w-[200px]">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索标题…"
          />
        </div>
        <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
          <option value="">全部项目</option>
          {(projectQuery.data || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as WorkItemType | '')}>
          <option value="">全部类型</option>
          {typeOptions.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex gap-2 mb-4 border-b border-border">
        <button
          type="button"
          onClick={() => setView('board')}
          className={`px-3 py-2 text-sm font-medium cursor-pointer ${view === 'board' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground'}`}
        >
          看板
        </button>
        <button
          type="button"
          onClick={() => setView('list')}
          className={`px-3 py-2 text-sm font-medium cursor-pointer ${view === 'list' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground'}`}
        >
          列表
        </button>
      </div>

      {view === 'list' ? (
        <div className="flex items-center gap-3 mb-4 flex-wrap">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as WorkItemStatus | '')}>
            <option value="">全部状态</option>
            {statusOptions.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [by, dir] = e.target.value.split(':');
              setSortBy(by as 'createdAt' | 'updatedAt');
              setSortDir(dir as 'asc' | 'desc');
            }}
          >
            <option value="createdAt:desc">最新创建</option>
            <option value="createdAt:asc">最早创建</option>
            <option value="updatedAt:desc">最近更新</option>
            <option value="updatedAt:asc">最早更新</option>
          </Select>
          <span className="text-sm text-muted-foreground">共 {total} 条</span>
        </div>
      ) : (
        <div className="flex items-center gap-3 mb-4 flex-wrap">
          <div className="relative">
            <Button variant="secondary" size="sm" onClick={() => setShowColMenu((v) => !v)}>
              列显隐
            </Button>
            {showColMenu && (
              <div className="absolute z-10 mt-1 right-0 bg-card border border-border rounded-lg p-2 shadow-lg w-44">
                {BOARD_COLUMNS.map((col) => (
                  <label key={col.key} className="flex items-center gap-2 text-sm py-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!hiddenColumns.has(col.key)}
                      onChange={() => toggleColumn(col.key)}
                    />
                    <span>{col.title}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {(error || (listQuery.error as Error)?.message) && (
        <div className="mb-4 p-3 bg-destructive/10 text-destructive rounded-lg text-sm">
          {error || (listQuery.error as Error)?.message}
        </div>
      )}

      {view === 'board' ? (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {visibleColumns.map((col) => (
            <BoardColumn
              key={col.key}
              column={col}
              search={search}
              projectId={projectFilter || undefined}
              type={typeFilter || undefined}
              nameOf={nameOf}
              nameOfBot={nameOfBot}
              nameOfProject={nameOfProject}
              nameOfSkill={nameOfSkill}
              onDetail={(item) => void openDetail(item)}
              onEdit={(item) => setEditItem(item)}
              onDelete={(item) => openDelete(item)}
              onReview={(item) => setReviewItem(item)}
              onBlock={(item) => setReasonAction({ item })}
              onBreakdown={(item) => {
                setCreateParentId(item.id);
                setCreateParentProjectId(item.projectId || '');
                setShowCreate(true);
              }}
              onAction={(fn) => run(fn)}
            />
          ))}
        </div>
      ) : (
        <>
          {loading ? (
            <div className="text-center text-muted-foreground py-16">加载中…</div>
          ) : items.length === 0 ? (
            <div className="text-center text-muted-foreground py-16">
              {typeFilter || statusFilter || search
                ? '无匹配条目，请调整筛选条件'
                : '暂无条目，点击右上角「新建」添加需求或任务'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="px-3 py-2 font-medium">标题</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap">状态</th>
                    <th className="px-3 py-2 font-medium">项目</th>
                    <th className="px-3 py-2 font-medium w-[10em]">负责人 / 执行Bot</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap">优先级</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap">创建 / 截止</th>
                    <th className="px-3 py-2 font-medium text-right whitespace-nowrap">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <WorkItemRow
                      key={item.id}
                      item={item}
                      nameOf={nameOf}
                      nameOfBot={nameOfBot}
                      nameOfProject={nameOfProject}
                      nameOfSkill={nameOfSkill}
                      onAction={(fn) => run(fn)}
                      onDetail={() => void openDetail(item)}
                      onEdit={() => setEditItem(item)}
                      onDelete={() => openDelete(item)}
                      onReview={() => setReviewItem(item)}
                      onBlock={() => setReasonAction({ item })}
                      onBreakdown={() => {
                        setCreateParentId(item.id);
                        setCreateParentProjectId(item.projectId || '');
                        setShowCreate(true);
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {total > pageSize && (
            <div className="flex items-center justify-between mt-4">
              <span className="text-sm text-muted-foreground">
                第 {page} 页 / 共 {Math.ceil(total / pageSize)} 页
              </span>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
                  上一页
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setPage((p) => p + 1)} disabled={page >= Math.ceil(total / pageSize)}>
                  下一页
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {showCreate && (
        <CreateTaskModal
          parentId={createParentId || undefined}
          defaultProjectId={createParentProjectId || undefined}
          onClose={() => setShowCreate(false)}
          onCreated={async () => {
            setShowCreate(false);
            await invalidate.workQueue(queryClient);
          }}
        />
      )}

      {detailItem && (
        <TaskDetailModal
          item={detailItem}
          nameOf={nameOf}
          nameOfBot={nameOfBot}
          nameOfProject={nameOfProject}
          nameOfSkill={nameOfSkill}
          onClose={() => setDetailItem(null)}
          onChanged={() => void invalidate.workQueue(queryClient)}
        />
      )}

      {editItem && (
        <EditTaskModal
          item={editItem}
          onClose={() => setEditItem(null)}
          onSaved={async () => {
            setEditItem(null);
            await invalidate.workQueue(queryClient);
          }}
        />
      )}

      {reasonAction && (
        <ReasonModal
          title="阻塞任务"
          confirmLabel="阻塞"
          onSubmit={async (reason) => {
            await workQueueService.block(reasonAction.item.id, currentUserId(), reason);
            setReasonAction(null);
            await invalidate.workQueue(queryClient);
          }}
          onClose={() => setReasonAction(null)}
        />
      )}

      {reviewItem && (
        <ReviewModal
          item={reviewItem}
          onClose={() => setReviewItem(null)}
          onDone={async () => {
            setReviewItem(null);
            await invalidate.workQueue(queryClient);
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleteItem}
        onClose={() => {
          if (!deleteLoading) setDeleteItem(null);
        }}
        onConfirm={() => void confirmDelete()}
        title="删除工作项"
        description={
          deleteItem ? (
            <>确定删除「{deleteItem.title}」？删除后可在「已取消」状态查看，不可撤销。</>
          ) : null
        }
        confirmText="删除"
        cancelText="取消"
        variant="danger"
        loading={deleteLoading}
      />
    </div>
  );
};

const WorkItemRow: React.FC<{
  item: WorkItem;
  nameOf: (employeeId?: string | null) => string;
  nameOfBot: (executorId?: string | null) => string;
  nameOfProject: (projectId?: string | null) => string;
  nameOfSkill: (skillId?: string | null) => string;
  onAction: (fn: () => Promise<unknown>) => void;
  onDetail: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReview: () => void;
  onBlock: () => void;
  onBreakdown: () => void;
}> = ({ item, nameOf, nameOfBot, nameOfProject, nameOfSkill, onAction, onDetail, onEdit, onDelete, onReview, onBlock, onBreakdown }) => {
  const me = currentUserId();
  const isAssignee = !!item.assignee && item.assignee === me;
  const isExecutor = !!item.executorId && item.executorId === me;
  const skills = item.skills || [];

  const actions: Array<{ label: string; run: () => Promise<unknown> }> = [];

  if (item.status === 'bot-completed' && isExecutor) {
    actions.push({
      label: '提交验收',
      run: () => workQueueService.submit(item.id, me),
    });
  }
  if (item.isBlocked) {
    actions.push({
      label: '解除阻塞',
      run: () => workQueueService.unblock(item.id, me),
    });
  }

  // 低频操作折叠进「更多」（⋯）
  const moreItems: Array<{ label: string; danger?: boolean; onClick: () => void }> = [];
  if (item.type === 'requirement' && item.status !== 'done' && item.status !== 'cancelled') {
    moreItems.push({ label: '拆解', onClick: onBreakdown });
  }
  if (!item.isBlocked && item.status !== 'done' && item.status !== 'cancelled') {
    moreItems.push({ label: '阻塞', onClick: onBlock });
  }
  if (item.status !== 'done' && item.status !== 'cancelled') {
    moreItems.push({ label: '删除', danger: true, onClick: onDelete });
  }

  const danger = item.isBlocked || isDueSoon(item.dueAt) || isOverdue(item.dueAt);

  return (
    <>
      <tr className={`border-b border-border last:border-0 ${danger ? 'bg-destructive/10' : 'hover:bg-muted/50'}`}>
      <td className="px-3 py-2 align-top">
        <div className="flex items-center gap-2 min-w-0">
          <Badge variant="neutral">{TYPE_LABELS[item.type]}</Badge>
          <button
            type="button"
            onClick={onDetail}
            className="text-foreground font-medium text-left truncate hover:text-primary hover:underline cursor-pointer min-w-0"
            title="查看详情"
          >
            {item.title}
          </button>
        </div>
      </td>
      <td className="px-3 py-2 align-top">
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <Badge variant={statusVariant(item.status)}>{STATUS_LABELS[item.status]}</Badge>
          {item.isBlocked && <Badge variant="error">阻塞</Badge>}
          {item.status === 'done' && item.resolution && (
            <Badge variant={item.resolution === 'accepted' ? 'success' : 'error'}>
              {RESOLUTION_LABELS[item.resolution]}
            </Badge>
          )}
        </div>
      </td>
      <td className="px-3 py-2 align-top">
        <span
          className="block w-[8em] truncate text-muted-foreground"
          title={nameOfProject(item.projectId) || '未指定'}
        >
          {nameOfProject(item.projectId) || '未指定'}
        </span>
      </td>
      <td className="px-3 py-2 align-top">
        <div className="space-y-0.5 text-xs max-w-[10em]">
          <div className="flex gap-1.5 min-w-0">
            <span className="shrink-0 text-muted-foreground">负责人</span>
            <span className="truncate text-foreground min-w-0">{nameOf(item.assignee) || '未分配'}</span>
          </div>
          <div className="flex gap-1.5 min-w-0">
            <span className="shrink-0 text-muted-foreground">执行Bot</span>
            <span className="truncate text-foreground min-w-0">{nameOfBot(item.executorId) || '未分配'}</span>
          </div>
        </div>
      </td>
      <td className="px-3 py-2 align-top">
        {item.priority ? (
          <Badge variant={priorityVariant(item.priority)}>{PRIORITY_LABELS[item.priority] || item.priority}</Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="px-3 py-2 align-top">
        <div className="space-y-0.5 text-xs whitespace-nowrap">
          <div className="text-muted-foreground">创建 {formatDateTime(item.createdAt)}</div>
          {item.dueAt ? (
            <div className="text-destructive">
              截止 {formatDateTime(item.dueAt)}（{formatDueCountdown(item.dueAt)}）
            </div>
          ) : (
            <div className="text-muted-foreground">截止 —</div>
          )}
        </div>
      </td>
      <td className="px-3 py-2 align-top">
        <div className="flex items-center gap-1.5 justify-end whitespace-nowrap">
          {item.status !== 'cancelled' && (
            <Button variant="secondary" size="sm" onClick={onEdit}>编辑</Button>
          )}
          {item.status === 'awaiting-review' && isAssignee && (
            <Button variant="primary" size="sm" onClick={onReview}>验收</Button>
          )}
          {actions.map((a) => (
            <Button key={a.label} variant="secondary" size="sm" onClick={() => onAction(a.run)}>
              {a.label}
            </Button>
          ))}
          <MoreActionsMenu items={moreItems} />
        </div>
      </td>
      </tr>
      {(item.description || skills.length > 0) && (
        <tr className="border-b border-border last:border-0 bg-muted/30">
          <td colSpan={7} className="px-3 py-2">
            <div className="text-xs text-muted-foreground space-y-1">
              {skills.length > 0 && (
                <div>
                  <span>技能：</span>
                  <span>{skills.map((sid) => nameOfSkill(sid) || sid).join('、')}</span>
                </div>
              )}
              {item.description && <div className="line-clamp-2 max-w-2xl">{item.description}</div>}
            </div>
          </td>
        </tr>
      )}
    </>
  );
};

// ==================== 任务详情（基础信息 + 状态跟踪） ====================

const SESSION_STATUS_LABELS: Record<string, string> = {
  active: '执行中',
  completed: '已结束',
};

const TaskDetailModal: React.FC<{
  item: WorkItem;
  nameOf: (employeeId?: string | null) => string;
  nameOfBot: (executorId?: string | null) => string;
  nameOfProject: (projectId?: string | null) => string;
  nameOfSkill: (skillId?: string | null) => string;
  onClose: () => void;
  onChanged: () => void;
}> = ({ item: initialItem, nameOf, nameOfBot, nameOfProject, nameOfSkill, onClose, onChanged }) => {
  const [item, setItem] = useState<WorkItem>(initialItem);
  const [activeTab, setActiveTab] = useState<'basic' | 'tracking'>('basic');
  const [error, setError] = useState('');
  const [sessions, setSessions] = useState<TaskSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const navigate = useNavigate();
  const me = currentUserId();

  const childrenQuery = useQuery(
    queryKeys.workQueue.children(initialItem.id),
    () => workQueueService.list({ parentId: initialItem.id, pageSize: 50 }),
    { enabled: initialItem.type === 'requirement' },
  );
  const children = childrenQuery.data?.items || [];

  useEffect(() => {
    let cancelled = false;
    setSessionsLoading(true);
    workQueueService
      .listSessions(initialItem.id)
      .then((list) => {
        if (!cancelled) setSessions(list || []);
      })
      .catch(() => {
        if (!cancelled) setSessions([]);
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialItem.id, item.updatedAt]);

  const run = useCallback(
    async (fn: () => Promise<WorkItem>) => {
      setError('');
      try {
        const updated = await fn();
        setItem(updated);
        onChanged();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [onChanged],
  );

  const isExecutor = !!item.executorId && item.executorId === me;

  const actions: Array<{ label: string; run: () => Promise<WorkItem> }> = [];
  if (item.status === 'bot-completed' && isExecutor) {
    actions.push({ label: '提交验收', run: () => workQueueService.submit(item.id, me) });
  }
  if (item.isBlocked) {
    actions.push({ label: '解除阻塞', run: () => workQueueService.unblock(item.id, me) });
  }

  const fields: Array<{ label: string; value: React.ReactNode }> = [
    {
      label: 'ID',
      value: <span className="font-mono text-xs break-all">{item.id}</span>,
    },
    {
      label: '编号',
      value: item.number ? <span className="font-mono">{item.number}</span> : '—',
    },
    { label: '负责人', value: nameOf(item.assignee) || '未分配' },
    { label: '执行Bot', value: nameOfBot(item.executorId) || '未分配' },
    { label: '项目', value: item.projectId ? nameOfProject(item.projectId) : '—' },
    {
      label: '优先级',
      value: item.priority ? PRIORITY_LABELS[item.priority] || item.priority : '—',
    },
    { label: '标签', value: item.tags && item.tags.length > 0 ? item.tags.join('、') : '—' },
    ...(item.dueAt ? [{ label: '截止', value: formatDateTime(item.dueAt) }] : []),
    ...(item.isBlocked && item.blockReason
      ? [{ label: '阻塞原因', value: item.blockReason }]
      : []),
  ];

  const actorLabel = (h: WorkItemHistoryEntry): string => {
    if (h.actorType === 'system') return '系统';
    if (h.actorType === 'bot') return nameOfBot(h.actorId) || 'Bot';
    if (h.actorType === 'human') return nameOf(h.actorId) || '人工';
    if (!h.actorId) return '系统';
    const botName = nameOfBot(h.actorId);
    if (botName && botName !== h.actorId) return botName;
    return nameOf(h.actorId) || h.actorId;
  };

  const historyRows = [...(item.history || [])].reverse();
  const completionNote =
    [...(item.history || [])]
      .reverse()
      .find((h) => h.action === 'bot-completed' && String(h.note || '').trim().length > 0)?.note || '';

  return (
    <Sheet open onClose={onClose} title={item.number || item.id} width="max-w-[50vw]">
      <div className="flex items-center justify-between gap-3 border-b border-border mb-4 -mt-1">
        <div className="flex items-center gap-4" role="tablist">
          {([
            { key: 'basic', label: '基础信息' },
            { key: 'tracking', label: '状态跟踪' },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`pb-2 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab.key
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap pb-2">
          <Badge variant="neutral">{TYPE_LABELS[item.type]}</Badge>
          <Badge variant={statusVariant(item.status)}>{STATUS_LABELS[item.status]}</Badge>
          {item.isBlocked && <Badge variant="error">阻塞</Badge>}
          {item.status === 'done' && item.resolution && (
            <Badge variant={item.resolution === 'accepted' ? 'success' : 'error'}>
              {RESOLUTION_LABELS[item.resolution]}
            </Badge>
          )}
        </div>
      </div>

      {activeTab === 'basic' && (
        <div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 mb-5 rounded-lg border border-border bg-muted/20 p-4 text-sm">
            {fields.map((field) => (
              <div key={field.label} className="min-w-0">
                <div className="text-xs text-muted-foreground mb-0.5">{field.label}</div>
                <div className="text-foreground break-words">{field.value}</div>
              </div>
            ))}
          </div>

          <h2 className="text-base font-semibold text-foreground mb-2">{item.title}</h2>

          {item.description && <MarkdownPreview source={item.description} className="mb-4" />}

          {item.skills && item.skills.length > 0 && (
            <div className="mb-4">
              <p className="text-xs font-medium text-foreground mb-1">关联技能</p>
              <div className="flex flex-wrap gap-1">
                {item.skills.map((skillId) => (
                  <span key={skillId} className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">
                    {nameOfSkill(skillId)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {error && <div className="mb-3 p-3 bg-destructive/10 text-destructive rounded-lg text-sm">{error}</div>}

          {actions.length > 0 && (
            <div className="flex gap-2 mb-5 flex-wrap">
              {actions.map((a) => (
                <Button key={a.label} variant="secondary" size="sm" onClick={() => void run(a.run)}>
                  {a.label}
                </Button>
              ))}
            </div>
          )}

          {item.type === 'requirement' && children.length > 0 && (
            <div className="mb-5">
              <h3 className="text-sm font-medium text-foreground mb-2">子任务（{children.length}）</h3>
              <ul className="space-y-1">
                {children.map((c) => (
                  <li key={c.id} className="text-xs text-muted-foreground flex items-center gap-2">
                    <span className="shrink-0 text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">
                      {STATUS_LABELS[c.status]}
                    </span>
                    <span className="truncate">{c.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {completionNote && (
            <div className="mb-5">
              <h3 className="text-sm font-medium text-foreground mb-2">完成备注</h3>
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-sm text-foreground whitespace-pre-wrap break-words">
                {completionNote}
              </div>
            </div>
          )}

          <div>
            <h3 className="text-sm font-medium text-foreground mb-2">执行会话</h3>
            {sessionsLoading ? (
              <p className="text-xs text-muted-foreground">加载中…</p>
            ) : sessions.length === 0 ? (
              <p className="text-xs text-muted-foreground">暂无执行会话</p>
            ) : (
              <ul className="space-y-2">
                {sessions.map((s) => (
                  <li
                    key={s.sessionId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm">
                        <Badge variant={s.status === 'active' ? 'info' : 'muted'}>
                          {SESSION_STATUS_LABELS[s.status] || s.status}
                        </Badge>
                        <span className="font-medium text-foreground truncate">
                          {nameOfBot(s.agentId) || s.agentId}
                        </span>
                        {s.createdAt && (
                          <span className="text-xs text-muted-foreground shrink-0">
                            {new Date(s.createdAt).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs text-muted-foreground break-all">{s.sessionId}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          void navigator.clipboard?.writeText(s.sessionId);
                        }}
                      >
                        复制
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => navigate(`/agents/${s.agentId}/sessions/${s.sessionId}`)}
                      >
                        查看会话
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {activeTab === 'tracking' && (
        <div>
          {historyRows.length === 0 ? (
            <p className="text-xs text-muted-foreground">暂无状态记录</p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/50 text-xs text-muted-foreground">
                    <th className="px-3 py-2 text-left font-medium">人/bot 操作</th>
                    <th className="px-3 py-2 text-left font-medium">操作后状态</th>
                    <th className="px-3 py-2 text-left font-medium">时间</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows.map((h, i) => {
                    const status = historyStatusOf(h);
                    const note = h.note || h.reason || '';
                    return (
                      <React.Fragment key={`${h.at}-${h.action}-${i}`}>
                        <tr className="border-t border-border align-top">
                          <td className="px-3 py-2 font-medium text-foreground">
                            {actorLabel(h)} · {ACTION_LABELS[h.action] || h.action}
                          </td>
                          <td className="px-3 py-2">
                            {status ? (
                              <Badge variant={statusVariant(status)}>{STATUS_LABELS[status]}</Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                            {h.at ? new Date(h.at).toLocaleString() : ''}
                          </td>
                        </tr>
                        {note && (
                          <tr className="border-t border-border/50 bg-muted/20">
                            <td colSpan={3} className="px-3 py-2 text-xs text-muted-foreground break-words">
                              <span className="font-medium text-foreground/70">备注：</span>
                              {note}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
};

// ==================== 编辑条目 ====================

type EditStep = 'basic' | 'assignment';

const EditTaskModal: React.FC<{
  item: WorkItem;
  onClose: () => void;
  onSaved: () => void;
}> = ({ item, onClose, onSaved }) => {
  const isTask = item.type === 'task';
  const [step, setStep] = useState<EditStep>('basic');

  // ---- Step 1: 基础信息 ----
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description || '');
  const [projectId, setProjectId] = useState(item.projectId || '');
  const [assignee, setAssignee] = useState(item.assignee || '');
  const [priority, setPriority] = useState(item.priority || '');
  const [dueAt, setDueAt] = useState(item.dueAt || '');
  const [tags, setTags] = useState((item.tags || []).join(', '));

  // ---- 下拉数据 ----
  const [projects, setProjects] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  // ---- Step 2: 任务分配 ----
  const [selectedBotId, setSelectedBotId] = useState(item.executorId || '');
  const [selectedSkills, setSelectedSkills] = useState<string[]>(item.skills || []);
  const [skillSearch, setSkillSearch] = useState('');
  const [skills, setSkills] = useState<Skill[]>([]);
  const [visibleBots, setVisibleBots] = useState<VisibleBotInfo[]>([]);
  const [loadingBot, setLoadingBot] = useState(false);
  const [loadingSkills, setLoadingSkills] = useState(false);

  // ---- 提交 ----
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // 加载项目和员工列表
  useEffect(() => {
    const loadOptions = async () => {
      setLoadingOptions(true);
      try {
        const [projectList, employeeList] = await Promise.all([
          projectService.getProjects(),
          employeeService.getEmployeesByOrganization({ type: EmployeeType.HUMAN }),
        ]);
        setProjects(projectList || []);
        setEmployees(employeeList || []);
      } catch {
        /* 静默处理 */
      } finally {
        setLoadingOptions(false);
      }
    };
    void loadOptions();
  }, []);

  // 负责人变更时，查询其可见的执行 Bot
  useEffect(() => {
    if (!assignee) {
      setVisibleBots([]);
      return;
    }
    setLoadingBot(true);
    connectorService
      .listEmployeeBots(assignee)
      .then((bots) => setVisibleBots(bots || []))
      .catch(() => setVisibleBots([]))
      .finally(() => setLoadingBot(false));
  }, [assignee]);

  // 进入分配步骤后，根据选中的执行 Bot 加载 skill 列表
  useEffect(() => {
    if (step !== 'assignment') return;
    setLoadingSkills(true);
    setSkillSearch('');
    if (selectedBotId) {
      skillService
        .getAgentSkills(selectedBotId)
        .then((rows) => setSkills(rows.map((r) => r.skill).filter((s): s is Skill => s !== null)))
        .catch(() => setSkills([]))
        .finally(() => setLoadingSkills(false));
    } else {
      skillService
        .getSkills({ status: 'active' })
        .then((list) => setSkills(list || []))
        .catch(() => setSkills([]))
        .finally(() => setLoadingSkills(false));
    }
  }, [selectedBotId, step]);

  const canSave = title.trim().length > 0;

  const handleNext = () => {
    if (!title.trim()) return;
    setStep('assignment');
  };

  const handleBack = () => {
    setStep('basic');
  };

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    setError('');
    try {
      await workQueueService.update(item.id, {
        title: title.trim(),
        description: description.trim() || undefined,
        projectId: projectId || null,
        assignee: assignee || null,
        priority: priority || null,
        dueAt: dueAt || null,
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
        skills: selectedSkills.length > 0 ? selectedSkills : null,
      });
      // 指派执行 Bot：仅在选中且与当前执行者不同时更新
      if (selectedBotId && selectedBotId !== item.executorId) {
        await workQueueService.assign(item.id, selectedBotId, currentUserId());
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open onClose={onClose} title={`编辑${isTask ? '任务' : '需求'}`} width="max-w-lg">
      {/* 步骤指示器（需求不分配执行 Bot，单步） */}
      {isTask && (
        <div className="flex items-center gap-2 mb-5">
          <StepIndicator num={1} label="基础信息" active={step === 'basic'} done={step === 'assignment'} />
          <div className="flex-1 h-px bg-muted mx-1" />
          <StepIndicator num={2} label="任务分配" active={step === 'assignment'} done={false} />
        </div>
      )}

      {/* ======== Step 1: 基础信息 ======== */}
      {step === 'basic' && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              标题 <span className="text-destructive">*</span>
            </label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">描述</label>
            <MarkdownEditor value={description} onChange={setDescription} height={300} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">项目</label>
              {loadingOptions ? (
                <div className="w-full border border-border rounded-lg px-3 py-2 text-sm text-muted-foreground">加载中…</div>
              ) : (
                <Select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full"
                >
                  <option value="">不指定项目</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">负责人</label>
              {loadingOptions ? (
                <div className="w-full border border-border rounded-lg px-3 py-2 text-sm text-muted-foreground">加载中…</div>
              ) : (
                <Select
                  value={assignee}
                  onChange={(e) => {
                    setAssignee(e.target.value);
                    setSelectedBotId('');
                    setSelectedSkills([]);
                  }}
                  className="w-full"
                >
                  <option value="">不指定负责人</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name || emp.email || emp.id}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">优先级</label>
              <Select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full"
              >
                <option value="">不指定</option>
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">截止时间</label>
              <Input
                type="datetime-local"
                value={toDatetimeLocal(dueAt)}
                onChange={(e) => setDueAt(datetimeLocalToISO(e.target.value))}
                className="w-full"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-1">标签</label>
            <Input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="逗号分隔，如：核心、紧急"
              className="w-full"
            />
          </div>

          {error && <div className="p-3 bg-destructive/10 text-destructive rounded-lg text-sm">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="md" onClick={onClose}>取消</Button>
            {isTask ? (
              <Button variant="primary" size="md" onClick={handleNext} disabled={!canSave}>下一步</Button>
            ) : (
              <Button variant="primary" size="md" onClick={() => void handleSave()} disabled={!canSave || saving}>
                {saving ? '保存中…' : '保存'}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* ======== Step 2: 任务分配 ======== */}
      {step === 'assignment' && (
        <div className="space-y-4">
          {/* Bot 选择区域 */}
          {!assignee ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground text-center">
              未指定负责人，无需分配执行 Bot
            </div>
          ) : loadingBot ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground text-center">
              正在查找负责人可见的执行 Bot…
            </div>
          ) : visibleBots.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground text-center">
              <p>{employees.find((e) => e.id === assignee)?.name || '该负责人'}尚未绑定专属助理或认领 Bot</p>
            </div>
          ) : (
            <div className="rounded-lg border border-border p-4">
              <p className="text-sm text-muted-foreground mb-3">
                负责人 <span className="font-medium text-foreground">{employees.find((e) => e.id === assignee)?.name || assignee}</span> 可见的执行 Bot：
              </p>
              <div className="space-y-2">
                {visibleBots.map((bot) => (
                  <label
                    key={bot.agentBotId}
                    className="flex items-start gap-3 p-3 rounded-lg border border-border cursor-pointer hover:bg-muted transition-colors"
                  >
                    <input
                      type="radio"
                      name="edit-bot-select"
                      checked={selectedBotId === bot.agentBotId}
                      onChange={() => {
                        setSelectedBotId(bot.agentBotId);
                        setSelectedSkills([]);
                        setSkillSearch('');
                      }}
                      className="mt-0.5"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground">{bot.name || bot.agentBotId}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {bot.source === 'assistant' ? '专属助理' : '认领的助理'}
                        {bot.role ? ` · ${bot.role}` : ''}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Skill 选择区域 */}
          <div className="rounded-lg border border-border p-4">
            <p className="text-sm font-medium text-foreground mb-2">选择执行技能</p>
            <p className="text-xs text-muted-foreground mb-3">
              {selectedBotId
                ? '展示当前执行 Bot 绑定的技能'
                : '未选择执行 Bot，展示全部可用技能'}
            </p>
            <SkillPicker
              skills={skills}
              loading={loadingSkills}
              selected={selectedSkills}
              onToggle={(skillId) => setSelectedSkills((prev) =>
                prev.includes(skillId) ? prev.filter((s) => s !== skillId) : [...prev, skillId],
              )}
              search={skillSearch}
              onSearchChange={setSkillSearch}
            />
          </div>

          {error && <div className="p-3 bg-destructive/10 text-destructive rounded-lg text-sm">{error}</div>}

          <div className="flex justify-between gap-2 pt-2">
            <Button variant="secondary" size="md" onClick={handleBack}>上一步</Button>
            <Button variant="primary" size="md" onClick={() => void handleSave()} disabled={saving}>
              {saving ? '保存中…' : '保存'}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
};

// ==================== 新建任务两步向导 ====================

type CreateStep = 'basic' | 'assignment';

const CreateTaskModal: React.FC<{
  onClose: () => void;
  onCreated: () => void;
  parentId?: string;
  defaultProjectId?: string;
}> = ({ onClose, onCreated, parentId, defaultProjectId }) => {
  const [step, setStep] = useState<CreateStep>('basic');

  // ---- Step 1: 基础信息 ----
  const [type, setType] = useState<WorkItemType>('task');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState(defaultProjectId || '');
  const [assignee, setAssignee] = useState(''); // 负责人 employee id
  const [priority, setPriority] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [tags, setTags] = useState('');

  // ---- 下拉数据 ----
  const [projects, setProjects] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  // ---- Step 2: 任务分配 ----
  const [selectedBotId, setSelectedBotId] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [skillSearch, setSkillSearch] = useState('');
  const [visibleBots, setVisibleBots] = useState<VisibleBotInfo[]>([]);
  const [loadingBot, setLoadingBot] = useState(false);
  const [loadingSkills, setLoadingSkills] = useState(false);

  // ---- 提交 ----
  const [submitting, setSubmitting] = useState(false);

  // 加载项目、员工和技能列表
  useEffect(() => {
    const loadOptions = async () => {
      setLoadingOptions(true);
      try {
        const [projectList, employeeList] = await Promise.all([
          projectService.getProjects(),
          employeeService.getEmployeesByOrganization({ type: EmployeeType.HUMAN }),
        ]);
        setProjects(projectList || []);
        setEmployees(employeeList || []);
      } catch {
        // 静默处理，下拉为空
      } finally {
        setLoadingOptions(false);
      }
    };
    void loadOptions();
  }, []);

  // 负责人变更时，查询其可见的执行 Bot（专属助理 + 认领的助理）
  useEffect(() => {
    if (!assignee) {
      setVisibleBots([]);
      setSelectedBotId('');
      return;
    }

    setLoadingBot(true);
    setSelectedBotId('');
    connectorService
      .listEmployeeBots(assignee)
      .then((bots) => {
        setVisibleBots(bots || []);
      })
      .catch(() => {
        setVisibleBots([]);
      })
      .finally(() => {
        setLoadingBot(false);
      });
  }, [assignee]);

  // 进入分配步骤后，根据选中的执行 Bot 加载 skill 列表：
  // 未选 Bot 展示全部 active skill；选中 Bot 则仅展示该 agent 绑定的 skill。
  useEffect(() => {
    if (step !== 'assignment') return;
    setLoadingSkills(true);
    setSelectedSkills([]);
    setSkillSearch('');
    if (selectedBotId) {
      skillService
        .getAgentSkills(selectedBotId)
        .then((rows) => setSkills(rows.map((r) => r.skill).filter((s): s is Skill => s !== null)))
        .catch(() => setSkills([]))
        .finally(() => setLoadingSkills(false));
    } else {
      skillService
        .getSkills({ status: 'active' })
        .then((list) => setSkills(list || []))
        .catch(() => setSkills([]))
        .finally(() => setLoadingSkills(false));
    }
  }, [selectedBotId, step]);

  const handleNext = () => {
    if (!title.trim()) return;
    if (type === 'task' && !projectId) return;
    setStep('assignment');
  };

  const handleBack = () => {
    setStep('basic');
  };

  const handleSubmit = async (skipAssignment = false) => {
    if (!title.trim()) return;
    if (type === 'task' && !projectId) return;
    setSubmitting(true);
    try {
      await workQueueService.create({
        type,
        title: title.trim(),
        description: description.trim() || undefined,
        parentId: parentId || undefined,
        projectId: projectId || undefined,
        assignee: assignee || undefined,
        createdBy: currentUserId(),
        executorId: skipAssignment ? undefined : (selectedBotId || undefined),
        priority: priority || undefined,
        dueAt: dueAt || undefined,
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
        skills: selectedSkills.length > 0 ? selectedSkills : undefined,
      });
      onCreated();
    } finally {
      setSubmitting(false);
    }
  };

  const selectedEmployee = employees.find((e) => e.id === assignee);
  const canGoNext = title.trim().length > 0 && (type !== 'task' || !!projectId);

  return (
    <Sheet
      open
      onClose={onClose}
      title={parentId ? '添加子任务' : `新建${type === 'task' ? '任务' : '需求'}`}
      width="max-w-lg"
    >
        {/* 步骤指示器（需求不分配执行 Bot，单步） */}
        {type === 'task' && (
          <div className="flex items-center gap-2 mb-5">
            <StepIndicator num={1} label="基础信息" active={step === 'basic'} done={step === 'assignment'} />
            <div className="flex-1 h-px bg-muted mx-1" />
            <StepIndicator num={2} label="任务分配" active={step === 'assignment'} done={false} />
          </div>
        )}

        {/* ======== Step 1: 基础信息 ======== */}
        {step === 'basic' && (
          <div className="space-y-4">            {!parentId && (
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">类型</label>
                <Select
                  value={type}
                  onChange={(e) => setType(e.target.value as WorkItemType)}
                  className="w-full"
                >
                  <option value="task">任务</option>
                  <option value="requirement">需求</option>
                </Select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                标题 <span className="text-destructive">*</span>
              </label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full"
                placeholder="请输入任务标题"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">描述</label>
              <MarkdownEditor value={description} onChange={setDescription} height={300} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  项目 {type === 'task' && <span className="text-destructive">*</span>}
                </label>
                {loadingOptions ? (
                  <div className="w-full border border-border rounded-lg px-3 py-2 text-sm text-muted-foreground">
                    加载中…
                  </div>
                ) : (
                  <Select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full"
                  >
                    <option value="" disabled={type === 'task'}>
                      {type === 'task' ? '请选择项目' : '不指定项目'}
                    </option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1">负责人</label>
                {loadingOptions ? (
                  <div className="w-full border border-border rounded-lg px-3 py-2 text-sm text-muted-foreground">
                    加载中…
                  </div>
                ) : (
                  <Select
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                    className="w-full"
                  >
                    <option value="">不指定负责人</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name || emp.email || emp.id}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">优先级</label>
                <Select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full"
                >
                  <option value="">不指定</option>
                  <option value="low">低</option>
                  <option value="medium">中</option>
                  <option value="high">高</option>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">截止时间</label>
                <Input
                  type="datetime-local"
                  value={toDatetimeLocal(dueAt)}
                  onChange={(e) => setDueAt(datetimeLocalToISO(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">标签</label>
              <Input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="逗号分隔，如：核心、紧急"
                className="w-full"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" size="md" onClick={onClose}>取消</Button>
              {type === 'task' ? (
                <Button variant="primary" size="md" onClick={handleNext} disabled={!canGoNext}>下一步</Button>
              ) : (
                <Button variant="primary" size="md" onClick={() => void handleSubmit(true)} disabled={!canGoNext || submitting}>
                  {submitting ? '创建中…' : '创建'}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* ======== Step 2: 任务分配 ======== */}
        {step === 'assignment' && (
          <div className="space-y-4">
            {/* 已选基础信息摘要 */}
            <div className="bg-muted rounded-lg p-3 text-sm space-y-1">
              <div className="flex gap-2">
                <span className="text-muted-foreground w-14 shrink-0">类型：</span>
                <span className="text-foreground">{TYPE_LABELS[type]}</span>
              </div>
              <div className="flex gap-2">
                <span className="text-muted-foreground w-14 shrink-0">标题：</span>
                <span className="text-foreground truncate">{title}</span>
              </div>
              {projectId && (
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-14 shrink-0">项目：</span>
                  <span className="text-foreground">
                    {projects.find((p) => p.id === projectId)?.name || projectId}
                  </span>
                </div>
              )}
              {selectedEmployee && (
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-14 shrink-0">负责人：</span>
                  <span className="text-foreground">{selectedEmployee.name || selectedEmployee.email}</span>
                </div>
              )}
            </div>

            {/* Bot 选择区域 */}
            {!assignee ? (
              <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground text-center">
                未指定负责人，无需分配执行 Bot
              </div>
            ) : loadingBot ? (
              <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground text-center">
                正在查找负责人可见的执行 Bot…
              </div>
            ) : visibleBots.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground text-center">
                <p>{selectedEmployee?.name || '该负责人'}尚未绑定专属助理或认领 Bot</p>
                <p className="text-xs text-muted-foreground mt-1">您可以跳过此步骤，负责人后续在 Rock 上自行选择执行 Bot</p>
              </div>
            ) : (
              <div className="rounded-lg border border-border p-4">
                <p className="text-sm text-muted-foreground mb-3">
                  负责人 <span className="font-medium text-foreground">{selectedEmployee?.name || assignee}</span> 可见的执行 Bot：
                </p>
                <div className="space-y-2">
                  {visibleBots.map((bot) => (
                    <label
                      key={bot.agentBotId}
                      className="flex items-start gap-3 p-3 rounded-lg border border-border cursor-pointer hover:bg-muted transition-colors"
                    >
                      <input
                        type="radio"
                        name="bot-select"
                        checked={selectedBotId === bot.agentBotId}
                        onChange={() => setSelectedBotId(bot.agentBotId)}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground">{bot.name || bot.agentBotId}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {bot.source === 'assistant' ? '专属助理' : '认领的助理'}
                          {bot.role ? ` · ${bot.role}` : ''}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  选择 Bot 后，任务将直接分配给它执行
                </p>
              </div>
            )}

            {/* Skill 选择区域 */}
            <div className="rounded-lg border border-border p-4">
              <p className="text-sm font-medium text-foreground mb-2">选择执行技能</p>
              <p className="text-xs text-muted-foreground mb-3">
                {selectedBotId
                  ? '展示当前执行 Bot 绑定的技能'
                  : '未选择执行 Bot，展示全部可用技能'}
              </p>
              <SkillPicker
                skills={skills}
                loading={loadingSkills}
                selected={selectedSkills}
                onToggle={(skillId) => setSelectedSkills((prev) =>
                  prev.includes(skillId) ? prev.filter((s) => s !== skillId) : [...prev, skillId],
                )}
                search={skillSearch}
                onSearchChange={setSkillSearch}
              />
            </div>

            <div className="flex justify-between gap-2 pt-2">
              <Button variant="secondary" size="md" onClick={handleBack}>上一步</Button>
              <div className="flex gap-2">
                <Button variant="secondary" size="md" onClick={() => handleSubmit(true)} disabled={submitting}>
                  {submitting ? '创建中…' : '跳过分配，直接创建'}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => handleSubmit(false)}
                  disabled={submitting || !selectedBotId}
                  title={
                    !assignee
                      ? '请先在基础信息中选择负责人'
                      : visibleBots.length === 0
                        ? '该负责人暂无可见 Bot，可跳过分配'
                        : !selectedBotId
                          ? '请选择一个 Bot'
                          : ''
                  }
                >
                  {submitting ? '创建中…' : '分配并创建'}
                </Button>
              </div>
            </div>
          </div>
        )}
    </Sheet>
  );
};

/** 低频操作的「更多」（⋯）下拉菜单，点击外部关闭。 */
function MoreActionsMenu({
  items,
}: {
  items: Array<{ label: string; danger?: boolean; onClick: () => void }>;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={menuRef} className="relative">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        aria-label="更多操作"
        className="px-2"
      >
        <EllipsisHorizontalIcon className="h-4 w-4" />
      </Button>
      {open && (
        <div className="absolute right-0 mt-1 w-40 bg-card border border-border rounded-lg shadow-lg z-20 py-1">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className={`block w-full text-left px-3 py-2 text-sm hover:bg-muted ${
                item.danger ? 'text-destructive' : 'text-foreground'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Skill 多选组件：搜索框 + 可滚动 checkbox 列表 + 选中计数。 */
function SkillPicker({
  skills,
  loading,
  selected,
  onToggle,
  search,
  onSearchChange,
}: {
  skills: Skill[];
  loading: boolean;
  selected: string[];
  onToggle: (skillId: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
}) {
  const keyword = search.trim().toLowerCase();
  const filtered = keyword
    ? skills.filter((s) =>
        s.name.toLowerCase().includes(keyword)
        || (s.slug || '').toLowerCase().includes(keyword)
        || (s.description || '').toLowerCase().includes(keyword),
      )
    : skills;

  return (
    <div>
      <Input
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="搜索技能名称、slug 或描述…"
        className="w-full mb-2"
      />
      {loading ? (
        <div className="text-sm text-muted-foreground py-2">加载技能列表…</div>
      ) : filtered.length === 0 ? (
        <div className="text-sm text-muted-foreground py-2">
          {keyword ? '未找到匹配的技能' : '暂无可用技能'}
        </div>
      ) : (
        <div className="max-h-40 overflow-y-auto">
          {filtered.map((skill) => (
            <label
              key={skill.id}
              className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted cursor-pointer text-sm"
            >
              <input
                type="checkbox"
                checked={selected.includes(skill.id)}
                onChange={() => onToggle(skill.id)}
                className="shrink-0"
              />
              <div className="min-w-0">
                <span className="text-foreground">{skill.name}</span>
                {skill.description && (
                  <span className="text-muted-foreground text-xs ml-2 truncate">— {skill.description}</span>
                )}
              </div>
            </label>
          ))}
        </div>
      )}
      {selected.length > 0 && (
        <p className="text-xs text-muted-foreground mt-2">已选 {selected.length} 个技能</p>
      )}
    </div>
  );
}

/** 步骤指示器 */
const StepIndicator: React.FC<{ num: number; label: string; active: boolean; done: boolean }> = ({
  num,
  label,
  active,
  done,
}) => {
  const circleClass = active
    ? 'bg-primary text-white'
    : done
      ? 'bg-success text-white'
      : 'bg-muted text-muted-foreground';
  const labelClass = active ? 'text-primary font-medium' : done ? 'text-success' : 'text-muted-foreground';

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${circleClass}`}>
        {done ? '✓' : num}
      </span>
      <span className={`text-xs ${labelClass}`}>{label}</span>
    </div>
  );
};

// ==================== 任务验收（通过 / 驳回 / 继续 + 备注） ====================

type ReviewAction = 'accept' | 'reject' | 'continue';

const ReviewModal: React.FC<{
  item: WorkItem;
  onClose: () => void;
  onDone: () => void;
}> = ({ item, onClose, onDone }) => {
  const [action, setAction] = useState<ReviewAction>('accept');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const options: Array<{ value: ReviewAction; label: string; description: string }> = [
    {
      value: 'accept',
      label: '验收通过',
      description: '成果合格，任务完成并关闭（终态）',
    },
    {
      value: 'reject',
      label: '驳回',
      description: '成果不合格，任务否决并关闭（终态，不再继续）',
    },
    {
      value: 'continue',
      label: '继续执行',
      description: '成果还需完善，打回给执行者修改后再次提交验收',
    },
  ];

  const handleConfirm = async () => {
    setSaving(true);
    setError('');
    try {
      const remark = reason.trim() || undefined;
      if (action === 'accept') {
        await workQueueService.accept(item.id, currentUserId(), remark);
      } else if (action === 'continue') {
        await workQueueService.continue(item.id, currentUserId(), remark);
      } else {
        await workQueueService.reject(item.id, currentUserId(), remark);
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open onClose={onClose} title="验收任务" width="max-w-md">
      <p className="text-sm text-muted-foreground mb-3">为「{item.title}」进行验收</p>

      <div className="space-y-2 mb-4">
        {options.map((opt) => (
          <label
            key={opt.value}
            className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
              action === opt.value ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted'
            }`}
          >
            <input
              type="radio"
              name="review-action"
              checked={action === opt.value}
              onChange={() => setAction(opt.value)}
              className="mt-0.5"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground">{opt.label}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
            </div>
          </label>
        ))}
      </div>

      <label className="block text-sm font-medium text-foreground mb-1">操作备注（可选）</label>
      <Textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        className="w-full"
        placeholder="填写验收结论或后续要求…"
      />

      {error && <div className="mt-3 p-3 bg-destructive/10 text-destructive rounded-lg text-sm">{error}</div>}

      <div className="flex justify-end gap-2 pt-3">
        <Button variant="secondary" size="md" onClick={onClose}>取消</Button>
        <Button variant="primary" size="md" onClick={() => void handleConfirm()} disabled={saving}>
          {saving ? '提交中…' : '确认'}
        </Button>
      </div>
    </Sheet>
  );
};

// ==================== 阻塞理由 ====================

const ReasonModal: React.FC<{
  title: string;
  confirmLabel: string;
  onSubmit: (reason: string) => Promise<void>;
  onClose: () => void;
}> = ({ title, confirmLabel, onSubmit, onClose }) => {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    setSaving(true);
    setError('');
    try {
      await onSubmit(reason.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open onClose={onClose} title={title} width="max-w-md">
        <label className="block text-sm font-medium text-foreground mb-1">理由</label>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          className="w-full"
          placeholder="请输入理由（可选）"
        />
        {error && <div className="mt-3 p-3 bg-destructive/10 text-destructive rounded-lg text-sm">{error}</div>}
        <div className="flex justify-end gap-2 pt-3">
          <Button variant="secondary" size="md" onClick={onClose}>取消</Button>
          <Button variant="primary" size="md" onClick={() => void handleSubmit()} disabled={saving}>
            {saving ? '处理中…' : confirmLabel}
          </Button>
        </div>
    </Sheet>
  );
};

export default WorkQueue;
