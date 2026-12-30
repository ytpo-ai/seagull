import React, { Fragment, useState } from 'react';
import { Menu, Transition } from '@headlessui/react';
import {
  ArrowLeftIcon,
  ArrowsRightLeftIcon,
  ClipboardDocumentIcon,
  EllipsisHorizontalIcon,
  PencilSquareIcon,
  TagIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from 'react-query';
import { invalidate, queryKeys } from '../lib/queryKeys';
import {
  BasicInfoTab,
  HandoverTab,
  LogTab,
  MemoTab,
  SessionTab,
  useAgentDetail,
} from '../components/agent-detail';
import { AssistantTemplateModal, EditAgentModal, useAgentListData } from '../components/agents';
import { agentService } from '../services/agentService';
import { authService } from '../services/authService';
import { Button, ConfirmDialog, Sheet } from '../components/ui';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';
import type { Agent } from '../types';

type TabKey = 'basic' | 'session' | 'log' | 'memo';

const TAB_LABEL: Record<TabKey, string> = {
  basic: '基础信息',
  session: '会话',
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

const ADMIN_ROLES = ['founder', 'co_founder', 'ceo', 'cto'];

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
  const [isTemplateOpen, setIsTemplateOpen] = useState(false);
  const [pendingSessionId, setPendingSessionId] = useState('');

  const {
    data: agent,
    isLoading: isAgentLoading,
    roleDisplayName,
    tierLabel,
    channelName,
    channelProtocols,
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

  const { data: currentUser } = useQuery(queryKeys.auth.currentUser, () => authService.getCurrentUser());
  const isAdmin = ADMIN_ROLES.includes(currentUser?.role || '');

  const invalidateDetail = () => {
    if (!agentId) return;
    void invalidate.agents(queryClient);
  };

  const isExclusiveAssistant = !!agent && businessRoles.some((r) => r.id === agent.roleId && r.code === 'human-exclusive-assistant');
  const isSeedBot = agent?.seed === true;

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

  const handleCopyKey = async () => {
    if (!agentId) {
      showToast('error', 'Bot ID 无效，无法复制 Key');
      return;
    }
    try {
      const { key } = await agentService.copyAgentApiKey(agentId);
      await navigator.clipboard.writeText(key);
      showToast('success', 'Agent API Key 已复制到剪贴板');
    } catch (error) {
      showToast('error', getErrorMessage(error, '复制失败，请稍后重试'));
    }
  };

  const handleDelete = () => {
    if (agent?.seed === true) {
      setIsDeleteOpen(false);
      return;
    }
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
      <div className="relative rounded-2xl bg-gradient-to-br from-slate-50 via-white to-blue-50/30 p-6 shadow-sm ring-1 ring-slate-200/50">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-100/40 via-transparent to-transparent" />
        </div>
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
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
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
            {agent && (
              <Menu as="div" className="relative">
                <Menu.Button
                  className="inline-flex items-center justify-center rounded-full border border-slate-200/70 bg-white/70 p-2 text-slate-500 transition-colors hover:bg-white hover:text-slate-700"
                  title="更多操作"
                  aria-label="更多操作"
                >
                  <EllipsisHorizontalIcon className="h-4 w-4" />
                </Menu.Button>
                <Transition
                  as={Fragment}
                  enter="transition ease-out duration-100"
                  enterFrom="transform opacity-0 scale-95"
                  enterTo="transform opacity-100 scale-100"
                  leave="transition ease-in duration-75"
                  leaveFrom="transform opacity-100 scale-100"
                  leaveTo="transform opacity-0 scale-95"
                >
                  <Menu.Items className="absolute right-0 z-20 mt-1 w-32 origin-top-right rounded-md border border-border bg-card py-1 shadow-lg focus:outline-none">
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={() => setIsEditOpen(true)}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                            active ? 'bg-muted' : ''
                          }`}
                        >
                          <PencilSquareIcon className="h-4 w-4" />
                          编辑
                        </button>
                      )}
                    </Menu.Item>
                    {isExclusiveAssistant && (
                      <Menu.Item>
                        {({ active }) => (
                          <button
                            onClick={() => setIsTemplateOpen(true)}
                            className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                              active ? 'bg-muted' : ''
                            }`}
                          >
                            <TagIcon className="h-4 w-4" />
                            模版
                          </button>
                        )}
                      </Menu.Item>
                    )}
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={handleCopyKey}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                            active ? 'bg-muted' : ''
                          }`}
                        >
                          <ClipboardDocumentIcon className="h-4 w-4" />
                          复制 Key
                        </button>
                      )}
                    </Menu.Item>
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={handleOpenHandover}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                            active ? 'bg-muted' : ''
                          }`}
                        >
                          <ArrowsRightLeftIcon className="h-4 w-4" />
                          交接
                        </button>
                      )}
                    </Menu.Item>
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={() => setIsDeleteOpen(true)}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-destructive ${
                            active ? 'bg-destructive/10' : ''
                          }`}
                        >
                          <TrashIcon className="h-4 w-4" />
                          删除
                        </button>
                      )}
                    </Menu.Item>
                  </Menu.Items>
                </Transition>
              </Menu>
            )}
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
        <BasicInfoTab agent={agent} roleName={roleDisplayName} tierLabel={tierLabel} channelName={channelName} channelProtocols={channelProtocols} />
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
          isAdmin={isAdmin}
        />
      )}

      {isTemplateOpen && agent && (
        <AssistantTemplateModal
          agent={agent}
          onClose={() => setIsTemplateOpen(false)}
          onChanged={invalidateDetail}
        />
      )}

      <Sheet open={isHandoverOpen} onClose={handleCloseHandover} title="岗位交接" size="medium">
        <HandoverTab agentId={agentId} lifecycleStatus={agent?.lifecycleStatus} />
      </Sheet>

      <ConfirmDialog
        open={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={handleDelete}
        title={isSeedBot ? '内置 Bot 不可删除' : '删除 Bot'}
        description={
          isSeedBot
            ? `「${agent?.name || ''}」是内置 Bot（seed 过程创建），不可删除。`
            : `确定要删除「${agent?.name || ''}」吗？此操作不可撤销。`
        }
        confirmText={isSeedBot ? '知道了' : '删除'}
        variant={isSeedBot ? 'default' : 'danger'}
        loading={deleteAgentMutation.isLoading}
      />

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};

export default AgentDetail;
