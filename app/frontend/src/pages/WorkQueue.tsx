import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  workQueueService,
  WorkItem,
  WorkItemStatus,
  WorkItemType,
} from '../services/workQueueService';
import projectService from '../services/projectService';
import { employeeService, EmployeeType } from '../services/employeeService';
import { agentService } from '../services/agentService';
import type { Project } from '../types';
import type { Agent } from '../types';
import type { Employee } from '../services/employeeService';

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
          <h1 className="text-xl font-semibold text-gray-900">任务队列</h1>
          <p className="text-sm text-gray-500">需求 → 任务 → 验收（完成 = 负责人接受）</p>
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
        <CreateTaskModal
          onClose={() => setShowCreate(false)}
          onCreated={async () => {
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
            执行者：{item.owner || '未领取'}
            {item.acceptedBy ? ` · 负责人：${item.acceptedBy}` : ''}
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

// ==================== 新建任务两步向导 ====================

type CreateStep = 'basic' | 'assignment';

const CreateTaskModal: React.FC<{
  onClose: () => void;
  onCreated: () => void;
}> = ({ onClose, onCreated }) => {
  const [step, setStep] = useState<CreateStep>('basic');

  // ---- Step 1: 基础信息 ----
  const [type, setType] = useState<WorkItemType>('task');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState('');
  const [acceptedBy, setAcceptedBy] = useState(''); // 负责人 employee id

  // ---- 下拉数据 ----
  const [projects, setProjects] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  // ---- Step 2: 任务分配 ----
  const [selectedBotId, setSelectedBotId] = useState('');
  const [boundBot, setBoundBot] = useState<Agent | null>(null);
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

  // 负责人变更时，查询其绑定的 Bot
  useEffect(() => {
    if (!acceptedBy) {
      setBoundBot(null);
      setSelectedBotId('');
      return;
    }

    const employee = employees.find((e) => e.id === acceptedBy);
    const botId = employee?.exclusiveAssistantAgentId || employee?.aiProxyAgentId;

    if (!botId) {
      setBoundBot(null);
      setSelectedBotId('');
      return;
    }

    setLoadingBot(true);
    agentService
      .getAgent(botId)
      .then((agent) => {
        setBoundBot(agent);
        // 默认不选中，让用户主动选择
      })
      .catch(() => {
        setBoundBot(null);
      })
      .finally(() => {
        setLoadingBot(false);
      });
  }, [acceptedBy, employees]);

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
        projectId: projectId || undefined,
        acceptedBy: acceptedBy || undefined,
        createdBy: currentUserId(),
        owner: skipAssignment ? undefined : (selectedBotId || undefined),
      });
      onCreated();
    } finally {
      setSubmitting(false);
    }
  };

  const selectedEmployee = employees.find((e) => e.id === acceptedBy);
  const canGoNext = title.trim().length > 0;

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-[520px] max-w-[92vw] max-h-[90vh] overflow-y-auto">
        {/* 步骤指示器 */}
        <div className="flex items-center gap-2 mb-5">
          <StepIndicator num={1} label="基础信息" active={step === 'basic'} done={step === 'assignment'} />
          <div className="flex-1 h-px bg-gray-200 mx-1" />
          <StepIndicator num={2} label="任务分配" active={step === 'assignment'} done={false} />
        </div>

        {/* ======== Step 1: 基础信息 ======== */}
        {step === 'basic' && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-gray-900">新建任务</h2>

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
                    value={acceptedBy}
                    onChange={(e) => setAcceptedBy(e.target.value)}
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

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={onClose}
                className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
              >
                取消
              </button>
              <button
                onClick={handleNext}
                disabled={!canGoNext}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
              >
                下一步
              </button>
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
            {!acceptedBy ? (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 text-center">
                未指定负责人，无需分配执行 Bot
              </div>
            ) : loadingBot ? (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-400 text-center">
                正在查找负责人绑定的 Bot…
              </div>
            ) : boundBot ? (
              <div className="rounded-lg border border-gray-200 p-4">
                <p className="text-sm text-gray-600 mb-3">
                  负责人 <span className="font-medium text-gray-800">{selectedEmployee?.name || acceptedBy}</span> 绑定的执行 Bot：
                </p>
                <label className="flex items-start gap-3 p-3 rounded-lg border border-blue-200 bg-blue-50 cursor-pointer hover:bg-blue-100 transition-colors">
                  <input
                    type="radio"
                    name="bot-select"
                    checked={selectedBotId === boundBot.id}
                    onChange={() => setSelectedBotId(boundBot.id)}
                    className="mt-0.5"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900">{boundBot.name}</p>
                    {boundBot.description && (
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{boundBot.description}</p>
                    )}
                    <p className="text-xs text-gray-400 mt-0.5">
                      {boundBot.tier ? `层级: ${boundBot.tier}` : ''}
                      {boundBot.isActive ? ' · 已激活' : ' · 未激活'}
                    </p>
                  </div>
                </label>
                <p className="text-xs text-gray-400 mt-2">
                  选择 Bot 后，任务将直接分配给它执行
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 text-center">
                <p>{selectedEmployee?.name || '该负责人'}尚未绑定专属 Bot</p>
                <p className="text-xs text-gray-400 mt-1">您可以跳过此步骤，负责人后续在 Rock 上自行选择执行 Bot</p>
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
                    !acceptedBy
                      ? '请先在基础信息中选择负责人'
                      : !boundBot
                        ? '该负责人未绑定 Bot，可跳过分配'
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

export default WorkQueue;