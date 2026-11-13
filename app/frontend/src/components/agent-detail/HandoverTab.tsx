import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { ArrowRightIcon, CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { agentService, AgentHandoverReason } from '../../services/agentService';

interface HandoverTabProps {
  agentId: string;
  lifecycleStatus?: 'active' | 'superseded' | 'archived';
}

const REASON_LABEL: Record<AgentHandoverReason, string> = {
  'model-change': '模型变更',
  'role-change': '角色变更',
};

const STATUS_LABEL: Record<string, string> = {
  active: '活跃',
  superseded: '已交接（归档）',
  archived: '已归档',
};

/**
 * 岗位交接（D-026 / AGENT_HANDOVER.MD §3）：人在 UI 发起 from → to 的换岗继承。
 * 交接后原 agent 记忆冻结、标记 superseded，新 agent 继承记忆引用 + 评价元数据。
 */
export const HandoverTab: React.FC<HandoverTabProps> = ({ agentId, lifecycleStatus }) => {
  const queryClient = useQueryClient();
  const [toAgentId, setToAgentId] = useState('');
  const [reason, setReason] = useState<AgentHandoverReason>('role-change');

  const { data: allAgents = [] } = useQuery(['agent-handover-candidates'], () => agentService.getAgents(), {
    enabled: !!agentId,
  });
  const { data: handovers = [], isLoading } = useQuery(
    ['agent-handovers', agentId],
    () => agentService.listAgentHandovers(agentId),
    { enabled: !!agentId },
  );

  const candidates = useMemo(
    () =>
      (allAgents || []).filter(
        (agent) =>
          String(agent.id || '') !== String(agentId || '') &&
          (agent.lifecycleStatus ?? 'active') === 'active' &&
          agent.isActive !== false,
      ),
    [allAgents, agentId],
  );

  const mutation = useMutation(
    () => agentService.handoverAgent(agentId, { toAgentId, reason, triggeredBy: 'human' }),
    {
      onSuccess: () => {
        setToAgentId('');
        queryClient.invalidateQueries(['agent-handovers', agentId]);
        queryClient.invalidateQueries(['agent-detail', agentId]);
        queryClient.invalidateQueries(['agents']);
        queryClient.invalidateQueries(['agent-handover-candidates']);
      },
    },
  );

  const isArchived = lifecycleStatus === 'superseded' || lifecycleStatus === 'archived';

  return (
    <div className="space-y-5">
      {isArchived && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div className="text-sm text-amber-800">
            <p className="font-medium">该 agent 已归档（{STATUS_LABEL[lifecycleStatus!] || lifecycleStatus}）</p>
            <p className="mt-1 text-amber-700">归档 agent 的记忆已冻结、不再接收新任务/新记忆；其记忆引用已由交接目标继承。</p>
          </div>
        </div>
      )}

      <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/50">
        <h3 className="text-sm font-semibold text-slate-800">发起岗位交接</h3>
        <p className="mt-1 text-xs text-slate-500">
          换岗（模型/角色变更）时，选择继承该 agent 记忆与经验的目标 agent；原 agent 将归档、记忆冻结只读。
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">继承目标 agent</label>
            <select
              value={toAgentId}
              onChange={(e) => setToAgentId(e.target.value)}
              disabled={isArchived || candidates.length === 0}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm transition-all focus:border-primary-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value="">{candidates.length === 0 ? '无可交接的活跃 agent' : '选择目标 agent'}</option>
              {candidates.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600">交接原因</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as AgentHandoverReason)}
              disabled={isArchived}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm transition-all focus:border-primary-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value="role-change">角色变更</option>
              <option value="model-change">模型变更</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            onClick={() => mutation.mutate()}
            disabled={!toAgentId || isArchived || mutation.isLoading}
            className="inline-flex items-center rounded-lg bg-gradient-to-r from-primary-500 to-primary-600 px-4 py-2.5 text-sm font-medium text-white shadow-md shadow-primary-500/20 transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
          >
            <ArrowRightIcon className="mr-1.5 h-4 w-4" />
            {mutation.isLoading ? '交接中…' : '确认交接'}
          </button>
          {mutation.isError && (
            <span className="text-xs text-rose-600">
              {(mutation.error as Error)?.message || '交接失败'}
            </span>
          )}
          {mutation.isSuccess && (
            <span className="inline-flex items-center text-xs text-emerald-600">
              <CheckCircleIcon className="mr-1 h-4 w-4" />
              交接完成
            </span>
          )}
        </div>
      </div>

      <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200/50">
        <h3 className="text-sm font-semibold text-slate-800">交接历史</h3>
        {isLoading ? (
          <div className="flex h-24 items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-b-2 border-primary-600" />
          </div>
        ) : handovers.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">暂无交接记录</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {handovers.map((handover) => (
              <li key={handover.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-700">
                    <span className="font-medium">{handover.fromAgentId}</span>
                    <ArrowRightIcon className="mx-1.5 inline h-3.5 w-3.5 text-slate-400" />
                    <span className="font-medium">{handover.toAgentId}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {REASON_LABEL[handover.reason] || handover.reason} · 发起人 {handover.triggeredBy || '-'} · 继承{' '}
                    {handover.inherited?.memoryRefs?.length ?? 0} 条记忆
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                    handover.status === 'completed'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/60'
                      : handover.status === 'failed'
                        ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/60'
                        : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200/60'
                  }`}
                >
                  {handover.status === 'completed' ? '已完成' : handover.status === 'failed' ? '失败' : '待处理'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
