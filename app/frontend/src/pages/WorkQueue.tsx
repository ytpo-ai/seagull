import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from 'react-query';
import { EllipsisHorizontalIcon } from '@heroicons/react/24/outline';
import { Badge, Button, Input, Select, Sheet, Textarea } from '../components/ui';
import {
  workQueueService,
  WorkItem,
  WorkItemEvent,
  WorkItemStatus,
  WorkItemType,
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
  'bot-completed': 'Bot 已完成',
  'awaiting-review': '待验收',
  done: '已完成',
  cancelled: '已取消',
};

const RESOLUTION_LABELS: Record<'accepted' | 'rejected', string> = {
  accepted: '已验收',
  rejected: '已驳回',
};

const EVENT_LABELS: Record<string, string> = {
  'session.start': '会话开始',
  'session.complete': '会话结束',
  'llm.request': '模型请求',
  'llm.usage': '模型用量',
  'llm.routed': '模型路由',
  'tool.call': '工具调用',
  'tool.result': '工具结果',
  'step.start': '步骤开始',
  'step.complete': '步骤完成',
  'run.complete': '运行完成',
};

/** 事件负载的紧凑摘要，供详情列表展示。 */
function eventSummary(type: string, payload: Record<string, unknown>): string {
  switch (type) {
    case 'tool.call':
      return `工具 ${String(payload.toolId ?? '')}`;
    case 'tool.result': {
      const ok = payload.ok === true ? '成功' : payload.ok === false ? '失败' : '';
      const err = payload.error ? ` · ${String(payload.error)}` : '';
      return `工具结果${ok ? ` · ${ok}` : ''}${err}`;
    }
    case 'run.complete':
      return `结果 ${String(payload.outcome ?? '')}`;
    case 'llm.usage': {
      const tokens = (payload.tokens || {}) as Record<string, unknown>;
      return `input=${tokens.input ?? 0} output=${tokens.output ?? 0}`;
    }
    case 'step.start':
    case 'step.complete':
      return `步骤 ${String(payload.stepId ?? '')}`;
    default:
      return '';
  }
}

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

/** 截止时间距今 < 1 小时 → 红色警示（红边框 + 红半透明背景） */
function isDueSoon(dueAt?: string): boolean {
  if (!dueAt) return false;
  const due = Date.parse(dueAt);
  if (Number.isNaN(due)) return false;
  return due - Date.now() < 60 * 60 * 1000;
}

function currentUserId(): string {
  try {
    const raw = localStorage.getItem('current_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      return String(parsed?.id || parsed?._id || parsed?.name || 'me');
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
  { key: 'bot-completed', title: 'Bot 已完成', filter: () => ({ status: 'bot-completed' }) },
  { key: 'awaiting-review', title: '待验收', filter: () => ({ status: 'awaiting-review' }) },
  { key: 'done', title: '已完成', filter: () => ({ status: 'done' }) },
];

const BoardCard: React.FC<{
  item: WorkItem;
  nameOf: (id?: string | null) => string;
  nameOfBot: (id?: string | null) => string;
  onDetail: () => void;
  onReview: () => void;
  onAction: (fn: () => Promise<unknown>) => void;
}> = ({ item, nameOf, nameOfBot, onDetail, onReview, onAction }) => {
  const me = currentUserId();
  const isAssignee = !!item.assignee && item.assignee === me;
  const isExecutor = !!item.executorId && item.executorId === me;
  const danger = item.isBlocked || isDueSoon(item.dueAt);
  return (
    <div className={`border rounded-lg p-3 ${danger ? 'border-destructive bg-destructive/10' : 'bg-card'}`}>
      <div className="flex items-center gap-1.5 flex-wrap">
        <Badge variant="neutral">{TYPE_LABELS[item.type]}</Badge>
        <Badge variant={statusVariant(item.status)}>{STATUS_LABELS[item.status]}</Badge>
        {item.isBlocked && <Badge variant="error">阻塞</Badge>}
      </div>
      <button
        type="button"
        onClick={onDetail}
        className="text-sm font-medium text-foreground mt-2 text-left hover:text-primary hover:underline line-clamp-2 w-full cursor-pointer"
        title="查看详情"
      >
        {item.title}
      </button>
      <p className="text-xs text-muted-foreground mt-1">负责人：{nameOf(item.assignee) || '未分配'}</p>
      <p className="text-xs text-muted-foreground mt-0.5">执行者：{nameOfBot(item.executorId) || '未分配'}</p>
      {item.dueAt && <p className="text-xs text-muted-foreground mt-0.5">截止：{new Date(item.dueAt).toLocaleDateString()}</p>}
      <div className="flex gap-1.5 mt-2 flex-wrap">
        {item.status === 'bot-completed' && isExecutor && (
          <Button size="sm" variant="secondary" onClick={() => onAction(() => workQueueService.submit(item.id, me))}>
            提交
          </Button>
        )}
        {item.status === 'awaiting-review' && isAssignee && (
          <Button size="sm" onClick={onReview}>
            验收
          </Button>
        )}
        {item.isBlocked && (
          <Button size="sm" variant="secondary" onClick={() => onAction(() => workQueueService.unblock(item.id, me))}>
            解除阻塞
          </Button>
        )}
      </div>
    </div>
  );
};

const BoardColumn: React.FC<{
  column: BoardColumnDef;
  search: string;
  nameOf: (id?: string | null) => string;
  nameOfBot: (id?: string | null) => string;
  onDetail: (item: WorkItem) => void;
  onReview: (item: WorkItem) => void;
  onAction: (fn: () => Promise<unknown>) => void;
}> = ({ column, search, nameOf, nameOfBot, onDetail, onReview, onAction }) => {
  const [pageSize, setPageSize] = useState(20);
  const query = useQuery(
    ['work-queue-board', column.key, search, pageSize],
    () => workQueueService.list({ ...column.filter(), search: search || undefined, page: 1, pageSize }),
    { keepPreviousData: true },
  );
  const items = query.data?.items || [];
  const total = query.data?.total || 0;

  return (
    <div className="w-64 shrink-0 flex flex-col max-h-[70vh]">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-foreground">{column.title}</span>
        <span className="text-xs text-muted-foreground">{total}</span>
      </div>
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
              onDetail={() => onDetail(item)}
              onReview={() => onReview(item)}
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
    </div>
  );
};

const WorkQueue: React.FC = () => {
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState<WorkItemType | ''>('');
  const [statusFilter, setStatusFilter] = useState<WorkItemStatus | ''>('');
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
  const [error, setError] = useState('');
  const [detailItem, setDetailItem] = useState<WorkItem | null>(null);
  const [detailEvents, setDetailEvents] = useState<WorkItemEvent[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editItem, setEditItem] = useState<WorkItem | null>(null);
  const [reviewItem, setReviewItem] = useState<WorkItem | null>(null);
  const [reasonAction, setReasonAction] = useState<{ item: WorkItem } | null>(null);

  const listQuery = useQuery(
    ['work-queue', { typeFilter, statusFilter, search, sortBy, sortDir, page, pageSize }],
    () =>
      workQueueService.list({
        type: typeFilter || undefined,
        status: statusFilter || undefined,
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
  }, [typeFilter, statusFilter, search, sortBy, sortDir]);

  const employeeQuery = useQuery('employees-human', () =>
    employeeService.getEmployeesByOrganization({ type: EmployeeType.HUMAN }),
  );
  const agentQuery = useQuery('agents', () => agentService.getAgents());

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

  const nameOf = useCallback(
    (employeeId?: string | null) => (employeeId ? employeeNames.get(employeeId) || employeeId : ''),
    [employeeNames],
  );

  const nameOfBot = useCallback(
    (executorId?: string | null) => (executorId ? agentNames.get(executorId) || executorId : ''),
    [agentNames],
  );

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        await queryClient.invalidateQueries(['work-queue']);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [queryClient],
  );

  const openDetail = useCallback(async (item: WorkItem) => {
    setDetailItem(item);
    setDetailEvents([]);
    setDetailLoading(true);
    try {
      const events = await workQueueService.listEvents(item.id);
      setDetailEvents(events || []);
    } catch {
      setDetailEvents([]);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleDelete = useCallback(async (item: WorkItem) => {
    const ok = window.confirm(`确定删除「${item.title}」？删除后可在「已取消」筛选查看`);
    if (!ok) return;
    try {
      await workQueueService.cancel(item.id, currentUserId());
      await queryClient.invalidateQueries(['work-queue']);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [queryClient]);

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
          <h1 className="text-xl font-semibold text-foreground">任务队列</h1>
          <p className="text-sm text-muted-foreground">需求 → 任务 → 验收（完成 = 负责人接受）</p>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={() => {
            setCreateParentId(null);
            setShowCreate(true);
          }}
        >
          新建
        </Button>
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
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as WorkItemType | '')}>
            <option value="">全部类型</option>
            {typeOptions.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as WorkItemStatus | '')}>
            <option value="">全部状态</option>
            {statusOptions.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索标题…"
            className="flex-1 min-w-[160px]"
          />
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
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索标题…"
            className="flex-1 min-w-[160px]"
          />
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
              nameOf={nameOf}
              nameOfBot={nameOfBot}
              onDetail={(item) => void openDetail(item)}
              onReview={(item) => setReviewItem(item)}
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
            <ul className="space-y-2">
              {items.map((item) => (
                <WorkItemRow
                  key={item.id}
                  item={item}
                  nameOf={nameOf}
                  nameOfBot={nameOfBot}
                  onAction={(fn) => run(fn)}
                  onDetail={() => void openDetail(item)}
                  onEdit={() => setEditItem(item)}
                  onDelete={() => void handleDelete(item)}
                  onReview={() => setReviewItem(item)}
                  onBlock={() => setReasonAction({ item })}
                  onBreakdown={() => {
                    setCreateParentId(item.id);
                    setShowCreate(true);
                  }}
                />
              ))}
            </ul>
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
          onClose={() => setShowCreate(false)}
          onCreated={async () => {
            setShowCreate(false);
            await queryClient.invalidateQueries(['work-queue']);
          }}
        />
      )}

      {detailItem && (
        <TaskDetailModal
          item={detailItem}
          events={detailEvents}
          eventsLoading={detailLoading}
          nameOf={nameOf}
          nameOfBot={nameOfBot}
          onClose={() => setDetailItem(null)}
          onChanged={() => void queryClient.invalidateQueries(['work-queue'])}
        />
      )}

      {editItem && (
        <EditTaskModal
          item={editItem}
          onClose={() => setEditItem(null)}
          onSaved={async () => {
            setEditItem(null);
            await queryClient.invalidateQueries(['work-queue']);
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
            await queryClient.invalidateQueries(['work-queue']);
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
            await queryClient.invalidateQueries(['work-queue']);
          }}
        />
      )}
    </div>
  );
};

const WorkItemRow: React.FC<{
  item: WorkItem;
  nameOf: (employeeId?: string | null) => string;
  nameOfBot: (executorId?: string | null) => string;
  onAction: (fn: () => Promise<unknown>) => void;
  onDetail: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReview: () => void;
  onBlock: () => void;
  onBreakdown: () => void;
}> = ({ item, nameOf, nameOfBot, onAction, onDetail, onEdit, onDelete, onReview, onBlock, onBreakdown }) => {
  const me = currentUserId();
  const isAssignee = !!item.assignee && item.assignee === me;
  const isExecutor = !!item.executorId && item.executorId === me;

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

  const danger = item.isBlocked || isDueSoon(item.dueAt);

  return (
    <li className={`border rounded-lg p-4 ${danger ? 'border-destructive bg-destructive/10' : 'bg-card'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Badge variant="neutral">{TYPE_LABELS[item.type]}</Badge>
            <Badge variant={statusVariant(item.status)}>{STATUS_LABELS[item.status]}</Badge>
            {item.isBlocked && <Badge variant="error">阻塞</Badge>}
            {item.status === 'done' && item.resolution && (
              <Badge variant={item.resolution === 'accepted' ? 'success' : 'error'}>
                {RESOLUTION_LABELS[item.resolution]}
              </Badge>
            )}
            <button
              type="button"
              onClick={onDetail}
              className="font-medium text-foreground truncate text-left hover:text-primary hover:underline cursor-pointer flex-1 min-w-0"
              title="查看详情"
            >
              {item.title}
            </button>
          </div>
          {item.description && (
            <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{item.description}</p>
          )}
          <p className="text-xs text-muted-foreground mt-1">
            负责人：{nameOf(item.assignee) || '未分配'}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            执行者：{nameOfBot(item.executorId) || '未分配'}
          </p>
          {(item.priority || item.dueAt || (item.tags && item.tags.length > 0) || (item.skills && item.skills.length > 0)) && (
            <p className="text-xs text-muted-foreground mt-0.5">
              {item.priority && <span className="mr-2">优先级：{PRIORITY_LABELS[item.priority] || item.priority}</span>}
              {item.dueAt && <span className="mr-2">截止：{new Date(item.dueAt).toLocaleDateString()}</span>}
              {item.tags && item.tags.length > 0 && <span className="mr-2">标签：{item.tags.join('、')}</span>}
              {item.skills && item.skills.length > 0 && <span>技能：{item.skills.length} 个</span>}
            </p>
          )}
        </div>
        <div className="flex gap-2 shrink-0 flex-wrap justify-end items-start">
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
      </div>
    </li>
  );
};

// ==================== 任务详情（信息 + 历史 + agent 工具回传事件） ====================

const TaskDetailModal: React.FC<{
  item: WorkItem;
  events: WorkItemEvent[];
  eventsLoading: boolean;
  nameOf: (employeeId?: string | null) => string;
  nameOfBot: (executorId?: string | null) => string;
  onClose: () => void;
  onChanged: () => void;
}> = ({ item: initialItem, events, eventsLoading, nameOf, nameOfBot, onClose, onChanged }) => {
  const [item, setItem] = useState<WorkItem>(initialItem);
  const [error, setError] = useState('');
  const me = currentUserId();

  const childrenQuery = useQuery(
    ['work-queue-children', initialItem.id],
    () => workQueueService.list({ parentId: initialItem.id, pageSize: 50 }),
    { enabled: initialItem.type === 'requirement' },
  );
  const children = childrenQuery.data?.items || [];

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

  const isAssignee = !!item.assignee && item.assignee === me;
  const isExecutor = !!item.executorId && item.executorId === me;

  const actions: Array<{ label: string; run: () => Promise<WorkItem> }> = [];
  if (item.status === 'bot-completed' && isExecutor) {
    actions.push({ label: '提交验收', run: () => workQueueService.submit(item.id, me) });
  }
  if (item.status === 'awaiting-review' && isAssignee) {
    actions.push({ label: '验收通过', run: () => workQueueService.accept(item.id, me) });
    actions.push({ label: '继续', run: () => workQueueService.continue(item.id, me) });
  }
  if (item.isBlocked) {
    actions.push({ label: '解除阻塞', run: () => workQueueService.unblock(item.id, me) });
  }

  return (
    <Sheet open onClose={onClose} title={item.title} width="max-w-xl">
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <Badge variant="neutral">{TYPE_LABELS[item.type]}</Badge>
        <Badge variant={statusVariant(item.status)}>{STATUS_LABELS[item.status]}</Badge>
        {item.isBlocked && <Badge variant="error">阻塞</Badge>}
        {item.status === 'done' && item.resolution && (
          <Badge variant={item.resolution === 'accepted' ? 'success' : 'error'}>
            {RESOLUTION_LABELS[item.resolution]}
          </Badge>
        )}
      </div>

        {item.description && <p className="text-sm text-muted-foreground mb-3">{item.description}</p>}

        {item.skills && item.skills.length > 0 && (
          <div className="mb-3">
            <p className="text-xs font-medium text-foreground mb-1">关联技能</p>
            <div className="flex flex-wrap gap-1">
              {item.skills.map((skillId) => (
                <span key={skillId} className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">
                  {skillId}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="text-xs text-muted-foreground mb-3 space-y-1">
          <p>负责人：{nameOf(item.assignee) || '未分配'}</p>
          <p>执行者：{nameOfBot(item.executorId) || '未分配'}</p>
          {item.projectId && <p>项目：{item.projectId}</p>}
          {item.isBlocked && item.blockReason && <p>阻塞原因：{item.blockReason}</p>}
        </div>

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

        <div className="mb-5">
          <h3 className="text-sm font-medium text-foreground mb-2">状态历史</h3>
          {item.history && item.history.length > 0 ? (
            <ul className="space-y-1">
              {[...item.history].reverse().map((h, i) => (
                <li key={i} className="text-xs text-muted-foreground flex gap-2 items-start">
                  <span className="shrink-0 text-muted-foreground">
                    {h.at ? new Date(h.at).toLocaleString() : ''}
                  </span>
                  <span className="font-medium shrink-0">{ACTION_LABELS[h.action] || h.action}</span>
                  <span className="text-muted-foreground">
                    {h.from ? (nameOfBot(h.from) !== h.from ? nameOfBot(h.from) : nameOf(h.from)) : '-'}
                    {' → '}
                    {h.to ? (nameOfBot(h.to) !== h.to ? nameOfBot(h.to) : nameOf(h.to)) : '-'}
                  </span>
                  {h.reason && <span className="text-muted-foreground">· {h.reason}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">暂无历史</p>
          )}
        </div>

        <div>
          <h3 className="text-sm font-medium text-foreground mb-2">Agent 工具回传事件</h3>
          {eventsLoading ? (
            <p className="text-xs text-muted-foreground">加载中…</p>
          ) : events.length === 0 ? (
            <p className="text-xs text-muted-foreground">暂无回传事件</p>
          ) : (
            <ul className="space-y-1">
              {events.map((e) => (
                <li key={e.eventId} className="text-xs text-muted-foreground flex gap-2 items-start">
                  <span className="shrink-0 text-muted-foreground">
                    {e.timestamp ? new Date(e.timestamp).toLocaleString() : ''}
                  </span>
                  <span className="font-medium shrink-0">{EVENT_LABELS[e.type] || e.type}</span>
                  <span className="text-muted-foreground">{eventSummary(e.type, e.payload)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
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
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full"
              rows={3}
            />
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
                type="date"
                value={dueAt ? dueAt.slice(0, 10) : ''}
                onChange={(e) => setDueAt(e.target.value ? new Date(e.target.value).toISOString() : '')}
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
}> = ({ onClose, onCreated, parentId }) => {
  const [step, setStep] = useState<CreateStep>('basic');

  // ---- Step 1: 基础信息 ----
  const [type, setType] = useState<WorkItemType>('task');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState('');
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
    setStep('assignment');
  };

  const handleBack = () => {
    setStep('basic');
  };

  const handleSubmit = async (skipAssignment = false) => {
    if (!title.trim()) return;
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
  const canGoNext = title.trim().length > 0;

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
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full"
                rows={3}
                placeholder="任务的详细描述（可选）"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">项目</label>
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
                  type="date"
                  value={dueAt ? dueAt.slice(0, 10) : ''}
                  onChange={(e) => setDueAt(e.target.value ? new Date(e.target.value).toISOString() : '')}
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