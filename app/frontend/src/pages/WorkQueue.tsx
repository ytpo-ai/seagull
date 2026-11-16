import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from 'react-query';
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
import type { Project } from '../types';
import type { Employee } from '../services/employeeService';

const STATUS_LABELS: Record<WorkItemStatus, string> = {
  pending: '待处理',
  planning: '规划中',
  planned: '已规划',
  'in-progress': '执行中',
  'awaiting-review': '待验收',
  blocked: '阻塞',
  done: '已完成',
  cancelled: '已取消',
};

/** 任务类型的状态枚举（不含需求专属的 planning/planned）。 */
const TASK_STATUSES: WorkItemStatus[] = ['pending', 'in-progress', 'awaiting-review', 'blocked', 'done', 'cancelled'];
/** 需求类型的状态枚举（不含任务专属的 in-progress/awaiting-review）。 */
const REQUIREMENT_STATUSES: WorkItemStatus[] = ['pending', 'planning', 'planned', 'blocked', 'done', 'cancelled'];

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
  planned: '完成规划',
  submitted: '提交验收',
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

const WorkQueue: React.FC = () => {
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState<WorkItemType | ''>('');
  const [statusFilter, setStatusFilter] = useState<WorkItemStatus | ''>('');
  const [search, setSearch] = useState('');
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
  const [botAction, setBotAction] = useState<{ item: WorkItem; mode: 'assign' | 'run' | 'handoff' } | null>(null);
  const [reasonAction, setReasonAction] = useState<{ item: WorkItem; kind: 'reject' | 'block' } | null>(null);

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
    { keepPreviousData: true },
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

  const statusOptions = useMemo(() => {
    if (typeFilter === 'task') return TASK_STATUSES;
    if (typeFilter === 'requirement') return REQUIREMENT_STATUSES;
    return Object.keys(STATUS_LABELS) as WorkItemStatus[];
  }, [typeFilter]);
  const typeOptions = useMemo(() => Object.keys(TYPE_LABELS) as WorkItemType[], []);

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">任务队列</h1>
          <p className="text-sm text-gray-500">需求 → 任务 → 验收（完成 = 负责人接受）</p>
        </div>
        <button
          onClick={() => {
            setCreateParentId(null);
            setShowCreate(true);
          }}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
        >
          新建
        </button>
      </div>

      <div className="flex items-center gap-3 mb-4">
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as WorkItemType | '')}
          className="border rounded-lg px-3 py-1.5 text-sm"
        >
          <option value="">全部类型</option>
          {typeOptions.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as WorkItemStatus | '')}
          className="border rounded-lg px-3 py-1.5 text-sm"
        >
          <option value="">全部状态</option>
          {statusOptions.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索标题…"
          className="border rounded-lg px-3 py-1.5 text-sm flex-1 min-w-[160px]"
        />
        <select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [by, dir] = e.target.value.split(':');
            setSortBy(by as 'createdAt' | 'updatedAt');
            setSortDir(dir as 'asc' | 'desc');
          }}
          className="border rounded-lg px-3 py-1.5 text-sm"
        >
          <option value="createdAt:desc">最新创建</option>
          <option value="createdAt:asc">最早创建</option>
          <option value="updatedAt:desc">最近更新</option>
          <option value="updatedAt:asc">最早更新</option>
        </select>
        <span className="text-sm text-gray-400">共 {total} 条</span>
      </div>

      {(error || (listQuery.error as Error)?.message) && (
        <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">
          {error || (listQuery.error as Error)?.message}
        </div>
      )}

      {loading ? (
        <div className="text-center text-gray-400 py-16">加载中…</div>
      ) : items.length === 0 ? (
        <div className="text-center text-gray-400 py-16">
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
              onBotAction={(mode) => setBotAction({ item, mode })}
              onReason={(kind) => setReasonAction({ item, kind })}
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
          <span className="text-sm text-gray-500">
            第 {page} 页 / 共 {Math.ceil(total / pageSize)} 页
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              上一页
            </button>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= Math.ceil(total / pageSize)}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              下一页
            </button>
          </div>
        </div>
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

      {botAction && (
        <BotActionModal
          item={botAction.item}
          mode={botAction.mode}
          onClose={() => setBotAction(null)}
          onDone={async () => {
            setBotAction(null);
            await queryClient.invalidateQueries(['work-queue']);
          }}
        />
      )}

      {reasonAction && (
        <ReasonModal
          title={reasonAction.kind === 'reject' ? '驳回任务' : '阻塞任务'}
          confirmLabel={reasonAction.kind === 'reject' ? '驳回' : '阻塞'}
          onSubmit={async (reason) => {
            if (reasonAction.kind === 'reject') {
              await workQueueService.reject(reasonAction.item.id, currentUserId(), reason);
            } else {
              await workQueueService.block(reasonAction.item.id, currentUserId(), reason);
            }
            setReasonAction(null);
            await queryClient.invalidateQueries(['work-queue']);
          }}
          onClose={() => setReasonAction(null)}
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
  onBotAction: (mode: 'assign' | 'run' | 'handoff') => void;
  onReason: (kind: 'reject' | 'block') => void;
  onBreakdown: () => void;
}> = ({ item, nameOf, nameOfBot, onAction, onDetail, onEdit, onDelete, onBotAction, onReason, onBreakdown }) => {
  const me = currentUserId();
  const isAssignee = !!item.assignee && item.assignee === me;
  const isExecutor = !!item.executorId && item.executorId === me;

  const actions: Array<{ label: string; run: () => Promise<unknown> }> = [];

  if (item.status === 'planning') {
    actions.push({
      label: '完成规划',
      run: () => workQueueService.plan(item.id, '', me),
    });
  }
  if (item.status === 'in-progress' && isExecutor) {
    actions.push({
      label: '提交验收',
      run: () => workQueueService.submit(item.id, me),
    });
  }
  if (item.status === 'awaiting-review' && isAssignee) {
    actions.push({
      label: '验收通过',
      run: () => workQueueService.accept(item.id, me),
    });
    actions.push({
      label: '继续',
      run: () => workQueueService.continue(item.id, me),
    });
  }
  if (item.status === 'blocked') {
    actions.push({
      label: '解除阻塞',
      run: () => workQueueService.unblock(item.id, me),
    });
  }

  return (
    <li className="border rounded-lg p-4 bg-white">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600">
              {TYPE_LABELS[item.type]}
            </span>
            <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700">
              {STATUS_LABELS[item.status]}
            </span>
            {item.status === 'done' && item.resolution && (
              <span
                className={`text-xs px-2 py-0.5 rounded ${
                  item.resolution === 'accepted'
                    ? 'bg-green-50 text-green-700'
                    : 'bg-red-50 text-red-700'
                }`}
              >
                {RESOLUTION_LABELS[item.resolution]}
              </span>
            )}
            <span className="font-medium text-gray-900 truncate">{item.title}</span>
          </div>
          {item.description && (
            <p className="text-sm text-gray-500 mt-1 line-clamp-2">{item.description}</p>
          )}
          <p className="text-xs text-gray-400 mt-1">
            负责人：{nameOf(item.assignee) || '未分配'}
          </p>
          <p className="text-xs text-gray-400 mt-0.5">
            执行者：{nameOfBot(item.executorId) || '未分配'}
          </p>
          {(item.priority || item.dueAt || (item.tags && item.tags.length > 0)) && (
            <p className="text-xs text-gray-400 mt-0.5">
              {item.priority && <span className="mr-2">优先级：{PRIORITY_LABELS[item.priority] || item.priority}</span>}
              {item.dueAt && <span className="mr-2">截止：{new Date(item.dueAt).toLocaleDateString()}</span>}
              {item.tags && item.tags.length > 0 && <span>标签：{item.tags.join('、')}</span>}
            </p>
          )}
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={onDetail}
            className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
          >
            详情
          </button>
          {item.type === 'requirement' && (item.status === 'planning' || item.status === 'planned') && (
            <button
              onClick={onBreakdown}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
            >
              拆解
            </button>
          )}
          {item.type === 'task' && item.status === 'pending' && (
            <button
              onClick={() => onBotAction('assign')}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
            >
              指派
            </button>
          )}
          {item.type === 'task' && (item.status === 'in-progress' || item.status === 'blocked') && (
            <button
              onClick={() => onBotAction('run')}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
            >
              换 Bot
            </button>
          )}
          {item.type === 'task' && item.status === 'in-progress' && (
            <button
              onClick={() => onBotAction('handoff')}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
            >
              交接
            </button>
          )}
          {item.status === 'awaiting-review' && isAssignee && (
            <button
              onClick={() => onReason('reject')}
              className="px-3 py-1 text-xs border rounded-lg text-red-600 border-red-200 hover:bg-red-50"
            >
              驳回
            </button>
          )}
          {(item.status === 'pending' || item.status === 'in-progress' || item.status === 'awaiting-review') && (
            <button
              onClick={() => onReason('block')}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
            >
              阻塞
            </button>
          )}
          {item.status !== 'cancelled' && (
            <button
              onClick={onEdit}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
            >
              编辑
            </button>
          )}
          {item.status !== 'done' && item.status !== 'cancelled' && (
            <button
              onClick={onDelete}
              className="px-3 py-1 text-xs border rounded-lg text-red-600 border-red-200 hover:bg-red-50"
            >
              删除
            </button>
          )}
          {actions.map((a) => (
            <button
              key={a.label}
              onClick={() => onAction(a.run)}
              className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
            >
              {a.label}
            </button>
          ))}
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
  if (item.status === 'planning') {
    actions.push({ label: '完成规划', run: () => workQueueService.plan(item.id, '', me) });
  }
  if (item.status === 'in-progress' && isExecutor) {
    actions.push({ label: '提交验收', run: () => workQueueService.submit(item.id, me) });
  }
  if (item.status === 'awaiting-review' && isAssignee) {
    actions.push({ label: '验收通过', run: () => workQueueService.accept(item.id, me) });
    actions.push({ label: '继续', run: () => workQueueService.continue(item.id, me) });
  }
  if (item.status === 'blocked') {
    actions.push({ label: '解除阻塞', run: () => workQueueService.unblock(item.id, me) });
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-[640px] max-w-[92vw] max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between mb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                {TYPE_LABELS[item.type]}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                {STATUS_LABELS[item.status]}
              </span>
              {item.status === 'done' && item.resolution && (
                <span
                  className={`text-xs px-2 py-0.5 rounded ${
                    item.resolution === 'accepted'
                      ? 'bg-green-50 text-green-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {RESOLUTION_LABELS[item.resolution]}
                </span>
              )}
            </div>
            <h2 className="text-lg font-semibold text-gray-900 mt-2">{item.title}</h2>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-1 text-sm border rounded-lg hover:bg-gray-50 shrink-0"
          >
            关闭
          </button>
        </div>

        {item.description && <p className="text-sm text-gray-600 mb-3">{item.description}</p>}

        <div className="text-xs text-gray-500 mb-3 space-y-1">
          <p>负责人：{nameOf(item.assignee) || '未分配'}</p>
          <p>执行者：{nameOfBot(item.executorId) || '未分配'}</p>
          {item.projectId && <p>项目：{item.projectId}</p>}
        </div>

        {error && <div className="mb-3 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}

        {actions.length > 0 && (
          <div className="flex gap-2 mb-5 flex-wrap">
            {actions.map((a) => (
              <button
                key={a.label}
                onClick={() => void run(a.run)}
                className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-50"
              >
                {a.label}
              </button>
            ))}
          </div>
        )}

        {item.type === 'requirement' && children.length > 0 && (
          <div className="mb-5">
            <h3 className="text-sm font-medium text-gray-700 mb-2">子任务（{children.length}）</h3>
            <ul className="space-y-1">
              {children.map((c) => (
                <li key={c.id} className="text-xs text-gray-600 flex items-center gap-2">
                  <span className="shrink-0 text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                    {STATUS_LABELS[c.status]}
                  </span>
                  <span className="truncate">{c.title}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mb-5">
          <h3 className="text-sm font-medium text-gray-700 mb-2">状态历史</h3>
          {item.history && item.history.length > 0 ? (
            <ul className="space-y-1">
              {[...item.history].reverse().map((h, i) => (
                <li key={i} className="text-xs text-gray-500 flex gap-2 items-start">
                  <span className="shrink-0 text-gray-400">
                    {h.at ? new Date(h.at).toLocaleString() : ''}
                  </span>
                  <span className="font-medium shrink-0">{ACTION_LABELS[h.action] || h.action}</span>
                  <span className="text-gray-400">
                    {h.from ? (nameOfBot(h.from) !== h.from ? nameOfBot(h.from) : nameOf(h.from)) : '-'}
                    {' → '}
                    {h.to ? (nameOfBot(h.to) !== h.to ? nameOfBot(h.to) : nameOf(h.to)) : '-'}
                  </span>
                  {h.reason && <span className="text-gray-400">· {h.reason}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-gray-400">暂无历史</p>
          )}
        </div>

        <div>
          <h3 className="text-sm font-medium text-gray-700 mb-2">Agent 工具回传事件</h3>
          {eventsLoading ? (
            <p className="text-xs text-gray-400">加载中…</p>
          ) : events.length === 0 ? (
            <p className="text-xs text-gray-400">暂无回传事件</p>
          ) : (
            <ul className="space-y-1">
              {events.map((e) => (
                <li key={e.eventId} className="text-xs text-gray-600 flex gap-2 items-start">
                  <span className="shrink-0 text-gray-400">
                    {e.timestamp ? new Date(e.timestamp).toLocaleString() : ''}
                  </span>
                  <span className="font-medium shrink-0">{EVENT_LABELS[e.type] || e.type}</span>
                  <span className="text-gray-500">{eventSummary(e.type, e.payload)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

// ==================== 编辑条目 ====================

const EditTaskModal: React.FC<{
  item: WorkItem;
  onClose: () => void;
  onSaved: () => void;
}> = ({ item, onClose, onSaved }) => {
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description || '');
  const [projectId, setProjectId] = useState(item.projectId || '');
  const [assignee, setAssignee] = useState(item.assignee || '');
  const [priority, setPriority] = useState(item.priority || '');
  const [dueAt, setDueAt] = useState(item.dueAt || '');
  const [tags, setTags] = useState((item.tags || []).join(', '));
  const [projects, setProjects] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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

  const canSave = title.trim().length > 0;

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
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-[520px] max-w-[92vw] max-h-[90vh] overflow-y-auto">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          编辑{item.type === 'task' ? '任务' : '需求'}
        </h2>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              标题 <span className="text-red-500">*</span>
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">描述</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              rows={3}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">项目</label>
              {loadingOptions ? (
                <div className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-400">加载中…</div>
              ) : (
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">不指定项目</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">负责人</label>
              {loadingOptions ? (
                <div className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-400">加载中…</div>
              ) : (
                <select
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">不指定负责人</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name || emp.email || emp.id}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">优先级</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">不指定</option>
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">截止时间</label>
              <input
                type="date"
                value={dueAt ? dueAt.slice(0, 10) : ''}
                onChange={(e) => setDueAt(e.target.value ? new Date(e.target.value).toISOString() : '')}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">标签</label>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="逗号分隔，如：核心、紧急"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          {error && <div className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
            >
              取消
            </button>
            <button
              onClick={() => void handleSave()}
              disabled={!canSave || saving}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? '保存中…' : '保存'}
            </button>
          </div>
        </div>
      </div>
    </div>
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
  const [loadingOptions, setLoadingOptions] = useState(true);

  // ---- Step 2: 任务分配 ----
  const [selectedBotId, setSelectedBotId] = useState('');
  const [visibleBots, setVisibleBots] = useState<VisibleBotInfo[]>([]);
  const [loadingBot, setLoadingBot] = useState(false);

  // ---- 提交 ----
  const [submitting, setSubmitting] = useState(false);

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
      });
      onCreated();
    } finally {
      setSubmitting(false);
    }
  };

  const selectedEmployee = employees.find((e) => e.id === assignee);
  const canGoNext = title.trim().length > 0;

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-[520px] max-w-[92vw] max-h-[90vh] overflow-y-auto">
        {/* 步骤指示器（需求不分配执行 Bot，单步） */}
        {type === 'task' && (
          <div className="flex items-center gap-2 mb-5">
            <StepIndicator num={1} label="基础信息" active={step === 'basic'} done={step === 'assignment'} />
            <div className="flex-1 h-px bg-gray-200 mx-1" />
            <StepIndicator num={2} label="任务分配" active={step === 'assignment'} done={false} />
          </div>
        )}

        {/* ======== Step 1: 基础信息 ======== */}
        {step === 'basic' && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-gray-900">新建{type === 'task' ? '任务' : '需求'}</h2>

            {!parentId && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">类型</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as WorkItemType)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="task">任务</option>
                  <option value="requirement">需求</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                标题 <span className="text-red-500">*</span>
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="请输入任务标题"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">描述</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                rows={3}
                placeholder="任务的详细描述（可选）"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">项目</label>
                {loadingOptions ? (
                  <div className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-400">
                    加载中…
                  </div>
                ) : (
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">不指定项目</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">负责人</label>
                {loadingOptions ? (
                  <div className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-400">
                    加载中…
                  </div>
                ) : (
                  <select
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">不指定负责人</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name || emp.email || emp.id}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">优先级</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">不指定</option>
                  <option value="low">低</option>
                  <option value="medium">中</option>
                  <option value="high">高</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">截止时间</label>
                <input
                  type="date"
                  value={dueAt ? dueAt.slice(0, 10) : ''}
                  onChange={(e) => setDueAt(e.target.value ? new Date(e.target.value).toISOString() : '')}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">标签</label>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="逗号分隔，如：核心、紧急"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={onClose}
                className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
              >
                取消
              </button>
              {type === 'task' ? (
                <button
                  onClick={handleNext}
                  disabled={!canGoNext}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  下一步
                </button>
              ) : (
                <button
                  onClick={() => void handleSubmit(true)}
                  disabled={!canGoNext || submitting}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? '创建中…' : '创建'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* ======== Step 2: 任务分配 ======== */}
        {step === 'assignment' && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-gray-900">任务分配</h2>

            {/* 已选基础信息摘要 */}
            <div className="bg-gray-50 rounded-lg p-3 text-sm space-y-1">
              <div className="flex gap-2">
                <span className="text-gray-500 w-14 shrink-0">类型：</span>
                <span className="text-gray-800">{TYPE_LABELS[type]}</span>
              </div>
              <div className="flex gap-2">
                <span className="text-gray-500 w-14 shrink-0">标题：</span>
                <span className="text-gray-800 truncate">{title}</span>
              </div>
              {projectId && (
                <div className="flex gap-2">
                  <span className="text-gray-500 w-14 shrink-0">项目：</span>
                  <span className="text-gray-800">
                    {projects.find((p) => p.id === projectId)?.name || projectId}
                  </span>
                </div>
              )}
              {selectedEmployee && (
                <div className="flex gap-2">
                  <span className="text-gray-500 w-14 shrink-0">负责人：</span>
                  <span className="text-gray-800">{selectedEmployee.name || selectedEmployee.email}</span>
                </div>
              )}
            </div>

            {/* Bot 选择区域 */}
            {!assignee ? (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 text-center">
                未指定负责人，无需分配执行 Bot
              </div>
            ) : loadingBot ? (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-400 text-center">
                正在查找负责人可见的执行 Bot…
              </div>
            ) : visibleBots.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 text-center">
                <p>{selectedEmployee?.name || '该负责人'}尚未绑定专属助理或认领 Bot</p>
                <p className="text-xs text-gray-400 mt-1">您可以跳过此步骤，负责人后续在 Rock 上自行选择执行 Bot</p>
              </div>
            ) : (
              <div className="rounded-lg border border-gray-200 p-4">
                <p className="text-sm text-gray-600 mb-3">
                  负责人 <span className="font-medium text-gray-800">{selectedEmployee?.name || assignee}</span> 可见的执行 Bot：
                </p>
                <div className="space-y-2">
                  {visibleBots.map((bot) => (
                    <label
                      key={bot.agentBotId}
                      className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors"
                    >
                      <input
                        type="radio"
                        name="bot-select"
                        checked={selectedBotId === bot.agentBotId}
                        onChange={() => setSelectedBotId(bot.agentBotId)}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900">{bot.name || bot.agentBotId}</p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {bot.source === 'assistant' ? '专属助理' : '认领的助理'}
                          {bot.role ? ` · ${bot.role}` : ''}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  选择 Bot 后，任务将直接分配给它执行
                </p>
              </div>
            )}

            <div className="flex justify-between gap-2 pt-2">
              <button
                onClick={handleBack}
                className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
              >
                上一步
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => handleSubmit(true)}
                  disabled={submitting}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                >
                  {submitting ? '创建中…' : '跳过分配，直接创建'}
                </button>
                <button
                  onClick={() => handleSubmit(false)}
                  disabled={submitting || !selectedBotId}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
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
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/** 步骤指示器 */
const StepIndicator: React.FC<{ num: number; label: string; active: boolean; done: boolean }> = ({
  num,
  label,
  active,
  done,
}) => {
  const circleClass = active
    ? 'bg-blue-600 text-white'
    : done
      ? 'bg-green-500 text-white'
      : 'bg-gray-200 text-gray-500';
  const labelClass = active ? 'text-blue-600 font-medium' : done ? 'text-green-600' : 'text-gray-400';

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${circleClass}`}>
        {done ? '✓' : num}
      </span>
      <span className={`text-xs ${labelClass}`}>{label}</span>
    </div>
  );
};

// ==================== 执行 Bot 生命周期动作（指派 / 换 Bot / 交接） ====================

const BotActionModal: React.FC<{
  item: WorkItem;
  mode: 'assign' | 'run' | 'handoff';
  onClose: () => void;
  onDone: () => void;
}> = ({ item, mode, onClose, onDone }) => {
  const [bots, setBots] = useState<VisibleBotInfo[]>([]);
  const [loadingBot, setLoadingBot] = useState(false);
  const [selectedBotId, setSelectedBotId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const title = mode === 'assign' ? '指派执行 Bot' : mode === 'run' ? '换执行 Bot' : '交接给 Bot';
  const confirmLabel = mode === 'assign' ? '指派' : mode === 'run' ? '换 Bot' : '交接';

  useEffect(() => {
    if (!item.assignee) {
      setBots([]);
      return;
    }
    setLoadingBot(true);
    connectorService
      .listEmployeeBots(item.assignee)
      .then((list) => setBots(list || []))
      .catch(() => setBots([]))
      .finally(() => setLoadingBot(false));
  }, [item.assignee]);

  const handleConfirm = async () => {
    if (!selectedBotId) return;
    setSaving(true);
    setError('');
    try {
      if (mode === 'run') {
        await workQueueService.run(item.id, selectedBotId);
      } else if (mode === 'handoff') {
        await workQueueService.handoff(item.id, item.executorId || '', selectedBotId);
      } else {
        await workQueueService.assign(item.id, selectedBotId, currentUserId());
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-[520px] max-w-[92vw] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="px-3 py-1 text-sm border rounded-lg hover:bg-gray-50 shrink-0">
            关闭
          </button>
        </div>

        <p className="text-sm text-gray-600 mb-3">
          为「{item.title}」{title}
        </p>

        {!item.assignee ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 text-center">
            未指定负责人，无法查询可见 Bot。请先在「编辑」中指定负责人。
          </div>
        ) : loadingBot ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-400 text-center">
            正在查找负责人可见的 Bot…
          </div>
        ) : bots.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 text-center">
            该负责人暂无可见的执行 Bot（专属助理 / 认领助理）
          </div>
        ) : (
          <div className="space-y-2 mb-4">
            {bots.map((bot) => (
              <label
                key={bot.agentBotId}
                className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors"
              >
                <input
                  type="radio"
                  name="bot-action"
                  checked={selectedBotId === bot.agentBotId}
                  onChange={() => setSelectedBotId(bot.agentBotId)}
                  className="mt-0.5"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">{bot.name || bot.agentBotId}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {bot.source === 'assistant' ? '专属助理' : '认领的助理'}
                    {bot.role ? ` · ${bot.role}` : ''}
                  </p>
                </div>
              </label>
            ))}
          </div>
        )}

        {error && <div className="mb-3 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">
            取消
          </button>
          <button
            onClick={() => void handleConfirm()}
            disabled={!selectedBotId || saving}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? '处理中…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

// ==================== 驳回 / 阻塞理由 ====================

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
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-[460px] max-w-[92vw]">
        <h2 className="text-lg font-semibold text-gray-900 mb-3">{title}</h2>
        <label className="block text-sm font-medium text-gray-700 mb-1">理由</label>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          placeholder="请输入理由（可选）"
        />
        {error && <div className="mt-3 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}
        <div className="flex justify-end gap-2 pt-3">
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">
            取消
          </button>
          <button
            onClick={() => void handleSubmit()}
            disabled={saving}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? '处理中…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default WorkQueue;