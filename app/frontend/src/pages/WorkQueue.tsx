import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  workQueueService,
  WorkItem,
  WorkItemStatus,
  WorkItemType,
} from '../services/workQueueService';

const STATUS_LABELS: Record<WorkItemStatus, string> = {
  pending: '待处理',
  planning: '规划中',
  planned: '已规划',
  'in-progress': '执行中',
  'awaiting-review': '待验收',
  accepted: '已验收',
  rejected: '已驳回',
  blocked: '阻塞',
  done: '已完成',
};

const TYPE_LABELS: Record<WorkItemType, string> = {
  requirement: '需求',
  task: '任务',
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
  const [items, setItems] = useState<WorkItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState<WorkItemType | ''>('');
  const [statusFilter, setStatusFilter] = useState<WorkItemStatus | ''>('');
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await workQueueService.list({
        type: typeFilter || undefined,
        status: statusFilter || undefined,
        page: 1,
        pageSize: 100,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [load],
  );

  const statusOptions = useMemo(() => Object.keys(STATUS_LABELS) as WorkItemStatus[], []);
  const typeOptions = useMemo(() => Object.keys(TYPE_LABELS) as WorkItemType[], []);

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">工作队列</h1>
          <p className="text-sm text-gray-500">需求 → 任务 → 验收（完成 = 验收人接受）</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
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
        <span className="text-sm text-gray-400">共 {total} 条</span>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}

      {loading ? (
        <div className="text-center text-gray-400 py-16">加载中…</div>
      ) : items.length === 0 ? (
        <div className="text-center text-gray-400 py-16">暂无条目</div>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <WorkItemRow key={item.id} item={item} onAction={(fn) => run(fn)} />
          ))}
        </ul>
      )}

      {showCreate && (
        <CreateModal
          onClose={() => setShowCreate(false)}
          onSubmit={async (payload) => {
            await workQueueService.create(payload);
            setShowCreate(false);
            await load();
          }}
        />
      )}
    </div>
  );
};

const WorkItemRow: React.FC<{
  item: WorkItem;
  onAction: (fn: () => Promise<unknown>) => void;
}> = ({ item, onAction }) => {
  const me = currentUserId();

  const actions: Array<{ label: string; run: () => Promise<unknown> }> = [];

  if (item.status === 'pending') {
    actions.push({
      label: '领取',
      run: () => workQueueService.claim(item.id, me),
    });
  }
  if (item.status === 'planning') {
    actions.push({
      label: '完成规划',
      run: () => workQueueService.plan(item.id, '', me),
    });
  }
  if (item.status === 'in-progress') {
    actions.push({
      label: '提交验收',
      run: () => workQueueService.submit(item.id, me),
    });
  }
  if (item.status === 'awaiting-review') {
    actions.push({
      label: '验收通过',
      run: () => workQueueService.accept(item.id, me),
    });
    actions.push({
      label: '驳回',
      run: () => workQueueService.reject(item.id, me),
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
            <span className="font-medium text-gray-900 truncate">{item.title}</span>
          </div>
          {item.description && (
            <p className="text-sm text-gray-500 mt-1 line-clamp-2">{item.description}</p>
          )}
          <p className="text-xs text-gray-400 mt-1">
            负责人：{item.owner || '未领取'}
            {item.acceptedBy ? ` · 验收人：${item.acceptedBy}` : ''}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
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

const CreateModal: React.FC<{
  onClose: () => void;
  onSubmit: (payload: {
    type: WorkItemType;
    title: string;
    description?: string;
    projectId?: string;
    acceptedBy?: string;
    createdBy?: string;
  }) => Promise<void>;
}> = ({ onClose, onSubmit }) => {
  const [type, setType] = useState<WorkItemType>('task');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState('');
  const [acceptedBy, setAcceptedBy] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        type,
        title: title.trim(),
        description: description.trim() || undefined,
        projectId: projectId.trim() || undefined,
        acceptedBy: acceptedBy.trim() || undefined,
        createdBy: currentUserId(),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-[480px] max-w-[90vw]">
        <h2 className="text-lg font-semibold mb-4">新建工作项</h2>
        <div className="space-y-3">
          <div>
            <label className="block text-sm mb-1">类型</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as WorkItemType)}
              className="w-full border rounded-lg px-3 py-2 text-sm"
            >
              <option value="task">任务</option>
              <option value="requirement">需求</option>
            </select>
          </div>
          <div>
            <label className="block text-sm mb-1">标题</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm"
              placeholder="做什么"
            />
          </div>
          <div>
            <label className="block text-sm mb-1">描述</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm"
              rows={3}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm mb-1">项目</label>
              <input
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm mb-1">验收人</label>
              <input
                value={acceptedBy}
                onChange={(e) => setAcceptedBy(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={onClose}
            className="px-4 py-2 border rounded-lg text-sm hover:bg-gray-50"
          >
            取消
          </button>
          <button
            onClick={submit}
            disabled={submitting || !title.trim()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? '提交中…' : '创建'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default WorkQueue;
