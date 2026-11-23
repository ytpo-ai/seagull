import React, { useState } from 'react';
import {
  ArrowLeftIcon,
  ArrowsRightLeftIcon,
  PencilSquareIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from 'react-query';
import {
  AGENT_DETAIL_QUERY_KEYS,
  BasicInfoTab,
  HandoverTab,
  LogTab,
  MemoTab,
  SessionTab,
  useAgentDetail,
} from '../components/agent-detail';
import { EditAgentModal, useAgentListData } from '../components/agents';
import { Button, ConfirmDialog, Sheet } from '../components/ui';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';
import type { Agent } from '../types';

type TabKey = 'basic' | 'session' | 'log' | 'memo';

const TAB_LABEL: Record<TabKey, string> = {
  basic: '基础信息',
  session: 'Session',
  log: '日志',
  memo: '备忘录',
};

const TAB_ORDER: TabKey[] = ['basic', 'session', 'log', 'memo'];

const resolveTab = (value: string | null): TabKey =>
  value && (TAB_ORDER as string[]).includes(value) ? (value as TabKey) : 'basic';

const getErrorMessage = (error: unknown, fallback: string): string => {
  const message = (error as any)?.response?.data?.message;
  return typeof message === 'string' && message ? message : fallback;
};

const AgentDetail: React.FC = () => {
  const { agentId = '' } = useParams<{ agentId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, showToast, clearToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<TabKey>(() => resolveTab(searchParams.get('tab')));
  const [isHandoverOpen, setIsHandoverOpen] = useState(() => searchParams.get('tab') === 'handover');
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [pendingSessionId, setPendingSessionId] = useState('');

  const {
    data: agent,
    isLoading: isAgentLoading,
    roleDisplayName,
    tierLabel,
    channelName,
    goBackToList,
  } = useAgentDetail(agentId);

  const {
    availableModels,
    availableTools,
    toolPermissionSets,
    businessRoles,
    updateAgentMutation,
    deleteAgentMutation,
  } = useAgentListData();

  const invalidateDetail = () => {
    if (!agentId) return;
    queryClient.invalidateQueries(AGENT_DETAIL_QUERY_KEYS.detail(agentId));
  };

  const handleViewSessionFromLog = (sessionId: string) => {
    setPendingSessionId(sessionId);
    setActiveTab('session');
  };

  const handleSelectTab = (tab: TabKey) => {
    setActiveTab(tab);
    if (isHandoverOpen) {
      setIsHandoverOpen(false);
    }
    if (searchParams.get('tab') === 'handover') {
      setSearchParams({}, { replace: true });
    }
  };

  const handleOpenHandover = () => {
    setIsHandoverOpen(true);
    setSearchParams({ tab: 'handover' }, { replace: true });
  };

  const handleCloseHandover = () => {
    setIsHandoverOpen(false);
    if (searchParams.get('tab') === 'handover') {
      setSearchParams({}, { replace: true });
    }
  };

  const handleSave = (updates: Partial<Agent>) => {
    if (!agentId) {
      showToast('error', 'Bot ID 无效，无法保存配置');
      return;
    }
    updateAgentMutation.mutate(
      { id: agentId, updates },
      {
        onSuccess: () => {
          invalidateDetail();
          setIsEditOpen(false);
          showToast('success', '已保存变更');
        },
        onError: (error) => showToast('error', getErrorMessage(error, '保存失败，请稍后重试')),
      },
    );
  };

  const handleDelete = () => {
    if (!agentId) {
      showToast('error', 'Bot ID 无效，无法删除');
      return;
    }
    deleteAgentMutation.mutate(agentId, {
      onSuccess: () => {
        setIsDeleteOpen(false);
        showToast('success', 'Bot 已删除');
        navigate('/agents');
      },
      onError: (error) => showToast('error', getErrorMessage(error, '删除失败，请稍后重试')),
    });
  };

  if (!agentId) {
    return (
      <div className="rounded-lg border border-border bg-card p-6">
        <p className="text-sm text-muted-foreground">未找到 Bot ID，请从 Bot 列表进入。</p>
        <Button className="mt-3" onClick={goBackToList}>
          <ArrowLeftIcon className="h-4 w-4" />
          返回 Bot 列表
        </Button>
      </div>
    );
  }

  if (isAgentLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-50 via-white to-blue-50/30 p-6 shadow-sm ring-1 ring-slate-200/50">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-100/40 via-transparent to-transparent" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <button
              onClick={goBackToList}
              className="mb-3 inline-flex items-center gap-1.5 text-sm text-slate-500 transition-colors hover:text-slate-700"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              返回 Bot 列表
            </button>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{agent?.name || 'Bot 详情'}</h1>
            <p className="mt-1.5 text-sm text-slate-500">{agent?.description || '查看 Bot 基础信息与运营数据'}</p>
          </div>
          <div className="flex flex-col gap-3 sm:items-end">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-slate-100/80 px-3.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200/60">
                {roleDisplayName}
              </span>
              <span className="rounded-full bg-slate-100/80 px-3.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200/60">
                {agent?.model?.name || '-'}
              </span>
              {channelName && (
                <span className="rounded-full bg-indigo-50/80 px-3.5 py-1.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200/60">
                  渠道: {channelName}
                </span>
              )}
              <span
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium ring-1 ${
                  agent?.isActive
                    ? 'bg-success/10 text-success ring-success/30'
                    : 'bg-muted text-muted-foreground ring-border'
                }`}
              >
                {agent?.lifecycleStatus === 'superseded'
                  ? '已交接'
                  : agent?.lifecycleStatus === 'archived'
                    ? '已归档'
                    : agent?.isActive
                      ? '活跃'
                      : '非活跃'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setIsEditOpen(true)} disabled={!agent}>
                <PencilSquareIcon className="h-4 w-4" />
                编辑
              </Button>
              <Button onClick={handleOpenHandover} disabled={!agent}>
                <ArrowsRightLeftIcon className="h-4 w-4" />
                交接
              </Button>
              <Button variant="danger" onClick={() => setIsDeleteOpen(true)} disabled={!agent}>
                <TrashIcon className="h-4 w-4" />
                删除
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="relative">
        <nav className="flex gap-1 border-b border-border">
          {TAB_ORDER.map((tab) => (
            <button
              key={tab}
              onClick={() => handleSelectTab(tab)}
              className={`relative px-4 py-3 text-sm font-medium transition-all duration-200 ${
                activeTab === tab ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span className="relative z-10">{TAB_LABEL[tab]}</span>
              {activeTab === tab && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-primary-500 to-primary-600" />
              )}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'basic' && agent && (
        <BasicInfoTab agent={agent} roleName={roleDisplayName} tierLabel={tierLabel} channelName={channelName} />
      )}
      {activeTab === 'session' && (
        <SessionTab
          agentId={agentId}
          agentName={agent?.name}
          externalSessionId={pendingSessionId}
          onExternalSessionHandled={() => setPendingSessionId('')}
        />
      )}
      {activeTab === 'log' && <LogTab agentId={agentId} onViewSession={handleViewSessionFromLog} />}
      {activeTab === 'memo' && <MemoTab agentId={agentId} agentName={agent?.name} />}

      {isEditOpen && agent && (
        <EditAgentModal
          agent={agent}
          availableModels={availableModels}
          availableTools={availableTools}
          toolPermissionSets={toolPermissionSets}
          businessRoles={businessRoles}
          isLoading={updateAgentMutation.isLoading}
          onClose={() => setIsEditOpen(false)}
          onSave={handleSave}
        />
      )}

      <Sheet open={isHandoverOpen} onClose={handleCloseHandover} title="岗位交接" width="max-w-2xl">
        <HandoverTab agentId={agentId} lifecycleStatus={agent?.lifecycleStatus} />
      </Sheet>

      <ConfirmDialog
        open={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={handleDelete}
        title="删除 Bot"
        description={`确定要删除「${agent?.name || ''}」吗？此操作不可撤销。`}
        confirmText="删除"
        variant="danger"
        loading={deleteAgentMutation.isLoading}
      />

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};

export default AgentDetail;
