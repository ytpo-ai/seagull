import React, { useEffect, useMemo, useState } from 'react';
import { PlusIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { authService } from '../services/authService';
import { meetingService } from '../services/meetingService';
import projectService from '../services/projectService';
import { connectorService, type SeatClaimInfo, type UnbindBlocker } from '../services/connectorService';
import { providerService } from '../services/providerService';
import { employeeService, EmployeeType } from '../services/employeeService';
import { queryKeys, invalidate } from '../lib/queryKeys';
import type { Agent } from '../types';
import { useToast } from '../hooks/useToast';
import Toast from '../components/Toast';
import { ConfirmDialog } from '../components/ui';
import {
  AgentCard,
  AgentListHeader,
  AssistantTemplateModal,
  CreateAgentModal,
  EditAgentModal,
  ExportAgentModal,
  getRoleDisplayName,
  getTierLabel,
  normalizeTier,
  type AgentSort,
  type TierFilter,
  useAgentListData,
} from '../components/agents';

const AGENTS_FILTER_STORAGE_KEY = 'agents:list:filters:v1';
const TIER_FILTER_ALLOWLIST: TierFilter[] = ['all', 'core_kernel', 'manager', 'executor', 'intern'];
const ADMIN_ROLES = ['founder', 'co_founder', 'ceo', 'cto'];

type AgentListPersistedFilters = {
  tierFilter?: string;
};

type ConfirmAction = { kind: 'delete' | 'toggle' | 'release'; agent: Agent };

const getErrorMessage = (error: unknown, fallback: string): string => {
  const message = (error as any)?.response?.data?.message;
  return typeof message === 'string' && message ? message : fallback;
};

const getUnbindBlockerText = (blocker: UnbindBlocker): string =>
  blocker === 'creator-bound'
    ? '该 Bot 由你创建，默认绑定，不可解除认领'
    : '该 Bot 已有会话历史，不可解绑，请使用工作交接';

const getInitialFilters = (): { tierFilter: TierFilter } => {
  if (typeof window === 'undefined') {
    return { tierFilter: 'all' };
  }

  try {
    const raw = window.localStorage.getItem(AGENTS_FILTER_STORAGE_KEY);
    if (!raw) {
      return { tierFilter: 'all' };
    }

    const parsed = JSON.parse(raw) as AgentListPersistedFilters;
    const tierFilter = TIER_FILTER_ALLOWLIST.includes(parsed.tierFilter as TierFilter)
      ? (parsed.tierFilter as TierFilter)
      : 'all';

    return { tierFilter };
  } catch {
    return { tierFilter: 'all' };
  }
};

const Agents: React.FC = () => {
  const navigate = useNavigate();
  const { toast, showToast, clearToast } = useToast();
  const [persistedFilters] = useState(getInitialFilters);
  const [projectIdFilter, setProjectIdFilter] = useState<string | undefined>(undefined);
  const [tierFilter, setTierFilter] = useState<TierFilter>(persistedFilters.tierFilter);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [sortBy, setSortBy] = useState<AgentSort>('default');
  const [page, setPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const {
    agents,
    isLoading,
    isFetching,
    agentsError,
    refetchAgents,
    total,
    totalPages,
    availableModels,
    availableTools,
    toolPermissionSets,
    businessRoles,
    roleMap,
    deleteAgentMutation,
    toggleAgentMutation,
    updateAgentMutation,
    createAgentMutation,
  } = useAgentListData({ projectIdFilter, tierFilter, searchKeyword: debouncedSearch, sortBy, page });

  const { data: projects = [] } = useQuery(queryKeys.projects.all, projectService.getProjects);
  const projectMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const project of projects) {
      if (project?.id) map.set(project.id, project.name);
    }
    return map;
  }, [projects]);

  const { data: activeProviders = [] } = useQuery(queryKeys.providers.active, providerService.listActive);
  const providerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const provider of activeProviders) {
      if (provider?.id) map.set(provider.id, provider.name);
    }
    return map;
  }, [activeProviders]);

  const queryClient = useQueryClient();
  const { data: currentUser } = useQuery(queryKeys.auth.currentUser, () => authService.getCurrentUser());
  const { data: claimContext } = useQuery(queryKeys.connector.claims, connectorService.listAllClaims);

  const claimMutation = useMutation(
    (payload: { agentBotId: string; employeeId?: string }) => connectorService.claim(payload),
    { onSuccess: () => void invalidate.connector(queryClient) },
  );
  const releaseMutation = useMutation(
    (agentBotId: string) => connectorService.release(agentBotId),
    { onSuccess: () => void invalidate.connector(queryClient) },
  );
  const handoffMutation = useMutation(
    (payload: { agentBotId: string; toEmployeeId: string }) =>
      connectorService.handoff(payload.agentBotId, payload.toEmployeeId),
    { onSuccess: () => void invalidate.connector(queryClient) },
  );

  const myEmployeeId = currentUser?.id || '';
  const isAdmin = ADMIN_ROLES.includes(currentUser?.role || '');
  const { data: members = [] } = useQuery(queryKeys.employees.organization, () => employeeService.getEmployees());
  const humanMembers = useMemo(
    () => members.filter((member) => member.type === EmployeeType.HUMAN),
    [members],
  );
  const employeeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of members) {
      if (member?.id) {
        map.set(member.id, member.name || member.email || member.id);
      }
    }
    return map;
  }, [members]);
  // 专属助理等绑定 bot：按 exclusiveAssistantAgentId / aiProxyAgentId 反查绑定员工（REQ-0202 增补）
  const boundAssistantOwnerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of members) {
      const assistantAgentId = member.exclusiveAssistantAgentId || member.aiProxyAgentId;
      if (assistantAgentId) {
        map.set(assistantAgentId, member.name || member.email || member.id);
      }
    }
    return map;
  }, [members]);
  const claimableSet = useMemo(
    () => new Set(claimContext?.claimableAgentIds || []),
    [claimContext],
  );
  const claimByAgentId = useMemo(() => {
    const map = new Map<string, SeatClaimInfo>();
    for (const claim of claimContext?.claims || []) {
      map.set(claim.agentBotId, claim);
    }
    return map;
  }, [claimContext]);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [templateAgent, setTemplateAgent] = useState<Agent | null>(null);
  const [exportAgent, setExportAgent] = useState<Agent | null>(null);
  const [startingChatAgentId, setStartingChatAgentId] = useState('');
  const [avatarLoadErrors, setAvatarLoadErrors] = useState<Record<string, boolean>>({});
  const [claimAssignAgent, setClaimAssignAgent] = useState<Agent | null>(null);
  const [handoffAgent, setHandoffAgent] = useState<Agent | null>(null);
  const [unbindBlocked, setUnbindBlocked] = useState<{ agent: Agent; blockers: UnbindBlocker[] } | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const next: AgentListPersistedFilters = {
      tierFilter,
    };
    try {
      window.localStorage.setItem(AGENTS_FILTER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore localStorage write failures (e.g. disabled storage, quota exceeded)
    }
  }, [tierFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchKeyword), 300);
    return () => window.clearTimeout(timer);
  }, [searchKeyword]);

  useEffect(() => {
    setPage(1);
  }, [tierFilter, debouncedSearch, projectIdFilter, sortBy]);

  const getAgentId = (agent: Agent | null): string => {
    return agent?.id || '';
  };

  const getAgentCandidateIds = (agent: Agent): string[] => {
    return Array.from(new Set([agent.id].filter(Boolean) as string[]));
  };

  const hasActiveFilters = tierFilter !== 'all' || searchKeyword.trim() !== '' || projectIdFilter !== undefined;

  const confirmLoading =
    confirmAction?.kind === 'delete'
      ? deleteAgentMutation.isLoading
      : confirmAction?.kind === 'toggle'
        ? toggleAgentMutation.isLoading
        : confirmAction?.kind === 'release'
          ? releaseMutation.isLoading
          : false;

  const isSeedDelete = confirmAction?.kind === 'delete' && confirmAction.agent.seed === true;

  const confirmTitle = isSeedDelete
    ? '内置 Bot 不可删除'
    : confirmAction?.kind === 'delete'
      ? '删除 AgentBot'
      : confirmAction?.kind === 'toggle'
        ? (confirmAction.agent.isActive ? '停用 AgentBot' : '启用 AgentBot')
        : '释放认领';

  const confirmDescription = confirmAction
    ? isSeedDelete
      ? `「${confirmAction.agent.name}」是内置 Bot（seed 过程创建），不可删除。`
      : confirmAction.kind === 'delete'
        ? `确定要删除「${confirmAction.agent.name}」吗？此操作不可撤销。`
        : confirmAction.kind === 'toggle'
          ? `确定要${confirmAction.agent.isActive ? '停用' : '启用'}「${confirmAction.agent.name}」吗？`
          : `确定要释放「${confirmAction.agent.name}」的认领吗？`
    : '';

  const confirmText = isSeedDelete
    ? '知道了'
    : confirmAction?.kind === 'toggle'
      ? (confirmAction.agent.isActive ? '停用' : '启用')
      : confirmAction?.kind === 'release'
        ? '释放'
        : '删除';

  const executeConfirm = () => {
    if (!confirmAction) return;
    const { kind, agent } = confirmAction;
    if (kind === 'delete' && agent.seed === true) {
      setConfirmAction(null);
      return;
    }
    const id = getAgentId(agent);
    if (!id) {
      showToast('error', 'AgentBot ID 无效，无法执行操作');
      setConfirmAction(null);
      return;
    }

    if (kind === 'delete') {
      deleteAgentMutation.mutate(id, {
        onSuccess: () => showToast('success', 'AgentBot 已删除'),
        onError: (error) => showToast('error', getErrorMessage(error, '删除失败，请稍后重试')),
      });
    } else if (kind === 'toggle') {
      toggleAgentMutation.mutate(
        { id, isActive: !agent.isActive },
        {
          onSuccess: () => showToast('success', agent.isActive ? '已停用' : '已启用'),
          onError: (error) => showToast('error', getErrorMessage(error, '更新状态失败，请稍后重试')),
        },
      );
    } else if (kind === 'release') {
      releaseMutation.mutate(id, {
        onSuccess: () => showToast('success', '已释放认领'),
        onError: (error) => showToast('error', getErrorMessage(error, '释放失败，请稍后重试')),
      });
    }
    setConfirmAction(null);
  };

  const handleDelete = (agent: Agent) => {
    setConfirmAction({ kind: 'delete', agent });
  };

  // 克隆：用该 bot 的配置创建新 bot（名称加「副本」后缀，丢弃身份/运行时字段）。
  const handleClone = (agent: Agent) => {
    const cloneName = `${agent.name} 副本`;
    const payload = {
      name: cloneName,
      roleId: agent.roleId,
      tier: agent.tier,
      model: agent.model ? { ...agent.model } : undefined,
      capabilities: [...(agent.capabilities || [])],
      systemPrompt: agent.systemPrompt,
      promptTemplateRef: agent.promptTemplateRef,
      config: agent.config,
      tools: [...(agent.tools || [])],
      skills: [...(agent.skills || [])],
      defaultActiveSkillIds: [...(agent.defaultActiveSkillIds || [])],
      personality: agent.personality ? { ...agent.personality } : undefined,
      learningAbility: agent.learningAbility,
      apiKeyId: agent.apiKeyId,
      projectId: agent.projectId,
      isActive: true,
    };

    createAgentMutation.mutate(payload as any, {
      onSuccess: () => showToast('success', `已克隆「${agent.name}」为「${cloneName}」`),
      onError: (error) => showToast('error', getErrorMessage(error, '克隆失败，请稍后重试')),
    });
  };

  const handleToggleActive = (agent: Agent) => {
    setConfirmAction({ kind: 'toggle', agent });
  };

  const handleRelease = (agent: Agent) => {
    const agentId = getAgentId(agent);
    const claim = agentId ? claimByAgentId.get(agentId) : undefined;
    if (claim && claim.canUnbind === false) {
      const blockers: UnbindBlocker[] = claim.unbindBlockers?.length
        ? claim.unbindBlockers
        : claim.boundBy === 'creator'
          ? ['creator-bound']
          : ['has-session-history'];
      setUnbindBlocked({ agent, blockers });
      return;
    }
    setConfirmAction({ kind: 'release', agent });
  };

  const handleHandoff = (targetEmployeeId: string) => {
    if (!handoffAgent) {
      return;
    }
    const agentId = getAgentId(handoffAgent);
    if (!agentId) {
      showToast('error', 'AgentBot ID 无效，无法交接');
      return;
    }
    handoffMutation.mutate(
      { agentBotId: agentId, toEmployeeId: targetEmployeeId },
      {
        onSuccess: () => {
          setHandoffAgent(null);
          setUnbindBlocked(null);
          showToast('success', '交接成功');
        },
        onError: (error) => showToast('error', getErrorMessage(error, '交接失败，请稍后重试')),
      },
    );
  };

  const handleStartChat = async (agent: Agent) => {
    const agentId = getAgentId(agent);
    if (!agentId) {
      showToast('error', 'AgentBot ID 无效，无法开始聊天');
      return;
    }
    if (!agent.isActive) {
      showToast('error', '该 AgentBot 当前未激活，请先启用后再开始聊天');
      return;
    }

    setStartingChatAgentId(agentId);
    try {
      const currentUser = await authService.getCurrentUser();
      if (!currentUser?.id) throw new Error('未获取到当前用户信息，请重新登录后重试');

      const meeting = await meetingService.getOrCreateOneToOneMeeting({
        employeeId: currentUser.id,
        employeeName: currentUser.name || currentUser.email || '用户',
        agentId,
        agentName: agent.name,
        agentCandidateIds: getAgentCandidateIds(agent),
      });

      navigate(`/meetings?meetingId=${encodeURIComponent(meeting.id)}`);
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : '创建一对一聊天失败');
    } finally {
      setStartingChatAgentId('');
    }
  };

  const handleViewDetail = (agent: Agent) => {
    const agentId = getAgentId(agent);
    if (!agentId) {
      showToast('error', 'AgentBot ID 无效，无法查看详情');
      return;
    }
    navigate(`/agents/${encodeURIComponent(agentId)}`);
  };

  const handleClaim = (agent: Agent) => {
    const agentId = getAgentId(agent);
    if (!agentId) {
      showToast('error', 'AgentBot ID 无效，无法认领');
      return;
    }
    if (isAdmin) {
      setClaimAssignAgent(agent);
      return;
    }
    claimMutation.mutate(
      { agentBotId: agentId },
      {
        onSuccess: () => showToast('success', '认领成功'),
        onError: (error) => showToast('error', getErrorMessage(error, '认领失败，请稍后重试')),
      },
    );
  };

  const handleAssignClaim = (targetEmployeeId: string) => {
    if (!claimAssignAgent) {
      return;
    }
    const agentId = getAgentId(claimAssignAgent);
    if (!agentId) {
      showToast('error', 'AgentBot ID 无效，无法分配');
      return;
    }
    claimMutation.mutate(
      { agentBotId: agentId, employeeId: targetEmployeeId },
      {
        onSuccess: () => {
          setClaimAssignAgent(null);
          showToast('success', '分配成功');
        },
        onError: (error) => showToast('error', getErrorMessage(error, '分配失败，请稍后重试')),
      },
    );
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (agentsError) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-sm font-medium text-foreground">加载 AgentBot 失败</p>
        <p className="mt-1 text-sm text-muted-foreground">{getErrorMessage(agentsError, '请稍后重试')}</p>
        <button
          onClick={() => refetchAgents()}
          className="mt-4 inline-flex items-center rounded-md border border-input px-3 py-2 text-sm text-foreground hover:bg-muted"
        >
          重试
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AgentListHeader
        tierFilter={tierFilter}
        onTierFilterChange={setTierFilter}
        searchKeyword={searchKeyword}
        onSearchKeywordChange={setSearchKeyword}
        onOpenCreate={() => setIsCreateModalOpen(true)}
        onRefresh={() => refetchAgents()}
        isRefreshing={isFetching}
        projectIdFilter={projectIdFilter}
        onProjectIdFilterChange={setProjectIdFilter}
        projects={projects}
        sortBy={sortBy}
        onSortByChange={setSortBy}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((agent) => {
          const agentId = getAgentId(agent) || agent.name;
          const role = roleMap.get(agent.roleId);
          const agentTier = normalizeTier(agent.tier || role?.tier);
          const resolvedId = getAgentId(agent);
          const isClaimable = claimableSet.has(resolvedId);
          const claimInfo = claimByAgentId.get(resolvedId);
          const claimedBy = claimInfo?.employeeId;
          const claimState = claimedBy
            ? (claimedBy === myEmployeeId ? 'mine' : 'others')
            : 'unclaimed';
          const isClaiming = claimMutation.isLoading || releaseMutation.isLoading || handoffMutation.isLoading;

          return (
            <AgentCard
              key={agentId}
              agent={agent}
              roleName={getRoleDisplayName(role)}
              tierLabel={getTierLabel(agentTier)}
              projectName={agent.projectId ? projectMap.get(agent.projectId) : undefined}
              modelChannelName={
                providerNameMap.get((agent.model as any)?.providerId) || agent.model?.provider
              }
              ownerName={
                boundAssistantOwnerMap.get(resolvedId) ||
                (claimedBy ? employeeNameMap.get(claimedBy) : undefined)
              }
              isStartingChat={startingChatAgentId === getAgentId(agent)}
              hasAvatarLoadError={!!avatarLoadErrors[agentId]}
              onAvatarError={() => setAvatarLoadErrors((prev) => ({ ...prev, [agentId]: true }))}
              onStartChat={() => handleStartChat(agent)}
              onViewDetail={() => handleViewDetail(agent)}
              onToggleActive={() => handleToggleActive(agent)}
              onEdit={() => {
                setEditingAgent(agent);
                setIsEditModalOpen(true);
              }}
              onDelete={() => handleDelete(agent)}
              onClone={() => handleClone(agent)}
              onExport={() => setExportAgent(agent)}
              isExclusiveAssistant={role?.code === 'human-exclusive-assistant'}
              onSetTemplate={() => setTemplateAgent(agent)}
              isClaimable={isClaimable}
              claimState={claimState}
              isClaiming={isClaiming}
              isAdmin={isAdmin}
              onClaim={() => handleClaim(agent)}
              onRelease={() => handleRelease(agent)}
              canUnbind={claimInfo?.canUnbind}
              unbindBlockers={claimInfo?.unbindBlockers}
              onHandoff={() => setHandoffAgent(agent)}
            />
          );
        })}

        {total === 0 && (
          <div className="col-span-full py-12 text-center">
            <UserGroupIcon className="mx-auto h-12 w-12 text-muted-foreground" />
            {hasActiveFilters ? (
              <>
                <h3 className="mt-2 text-sm font-medium text-foreground">暂无匹配结果</h3>
                <p className="mt-1 text-sm text-muted-foreground">当前筛选条件下暂无 AgentBot</p>
                <button
                  onClick={() => {
                    setSearchKeyword('');
                    setTierFilter('all');
                    setProjectIdFilter(undefined);
                  }}
                  className="mt-4 inline-flex items-center rounded-md border border-input px-3 py-2 text-sm text-foreground hover:bg-muted"
                >
                  清除筛选
                </button>
              </>
            ) : (
              <>
                <h3 className="mt-2 text-sm font-medium text-foreground">没有AgentBot</h3>
                <p className="mt-1 text-sm text-muted-foreground">开始创建你的第一个AI AgentBot</p>
                <div className="mt-6">
                  <button
                    onClick={() => setIsCreateModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                  >
                    <PlusIcon className="h-4 w-4" />
                    创建AgentBot
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-sm text-muted-foreground">共 {total} 个 AgentBot</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isFetching}
              className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-muted disabled:opacity-50"
            >
              上一页
            </button>
            <span className="text-sm text-muted-foreground">
              {page} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || isFetching}
              className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-muted disabled:opacity-50"
            >
              下一页
            </button>
          </div>
        </div>
      )}

      {isCreateModalOpen && (
        <CreateAgentModal
          availableModels={availableModels}
          availableTools={availableTools}
          toolPermissionSets={toolPermissionSets}
          businessRoles={businessRoles}
          isLoading={createAgentMutation.isLoading}
          onClose={() => setIsCreateModalOpen(false)}
          onCreate={(payload) => {
            createAgentMutation.mutate(payload as any, {
              onSuccess: () => setIsCreateModalOpen(false),
              onError: (error) => showToast('error', getErrorMessage(error, '创建失败，请稍后重试')),
            });
          }}
        />
      )}

      {isEditModalOpen && editingAgent && (
        <EditAgentModal
          agent={editingAgent}
          availableModels={availableModels}
          availableTools={availableTools}
          toolPermissionSets={toolPermissionSets}
          businessRoles={businessRoles}
          isLoading={updateAgentMutation.isLoading}
          isAdmin={isAdmin}
          onClose={() => {
            setIsEditModalOpen(false);
            setEditingAgent(null);
          }}
          onSave={(updates) => {
            const id = getAgentId(editingAgent);
            if (!id) {
              showToast('error', 'AgentBot ID 无效，无法保存配置');
              return;
            }
            updateAgentMutation.mutate(
              { id, updates },
              {
                onSuccess: () => {
                  setIsEditModalOpen(false);
                  setEditingAgent(null);
                  showToast('success', '已保存变更');
                },
                onError: (error) => showToast('error', getErrorMessage(error, '保存失败，请稍后重试')),
              },
            );
          }}
        />
      )}

      {templateAgent && (
        <AssistantTemplateModal
          agent={templateAgent}
          onClose={() => setTemplateAgent(null)}
          onChanged={() => refetchAgents()}
        />
      )}

      {exportAgent && (
        <ExportAgentModal agent={exportAgent} onClose={() => setExportAgent(null)} />
      )}

      {claimAssignAgent && (
        <div className="fixed inset-0 z-[66] bg-black/30 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-card shadow-xl p-5">
            <h3 className="text-base font-semibold text-foreground">分配 bot 给成员</h3>
            <p className="mt-1 text-sm text-muted-foreground">为「{claimAssignAgent.name}」选择认领成员。</p>

            <ul className="mt-4 max-h-80 overflow-y-auto divide-y divide-gray-100 rounded-md border border-border">
              {humanMembers.map((member) => (
                <li key={member.id}>
                  <button
                    type="button"
                    onClick={() => handleAssignClaim(member.id)}
                    disabled={claimMutation.isLoading}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
                  >
                    <span className="truncate text-sm text-foreground">
                      {member.name || member.email || member.id}
                    </span>
                    {member.id === myEmployeeId && (
                      <span className="text-xs text-muted-foreground">自己</span>
                    )}
                  </button>
                </li>
              ))}
              {humanMembers.length === 0 && (
                <li className="px-3 py-4 text-center text-sm text-muted-foreground">暂无成员</li>
              )}
            </ul>

            <div className="mt-5 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setClaimAssignAgent(null)}
                className="px-3 py-1.5 text-sm rounded-md border border-input text-foreground hover:bg-muted"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {handoffAgent && (
        <div className="fixed inset-0 z-[66] bg-black/30 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-card shadow-xl p-5">
            <h3 className="text-base font-semibold text-foreground">工作交接</h3>
            <p className="mt-1 text-sm text-muted-foreground">为「{handoffAgent.name}」选择交接成员。</p>

            <ul className="mt-4 max-h-80 overflow-y-auto divide-y divide-gray-100 rounded-md border border-border">
              {humanMembers.map((member) => {
                const currentOwnerId = claimByAgentId.get(getAgentId(handoffAgent))?.employeeId;
                return (
                  <li key={member.id}>
                    <button
                      type="button"
                      onClick={() => handleHandoff(member.id)}
                      disabled={handoffMutation.isLoading}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
                    >
                      <span className="truncate text-sm text-foreground">
                        {member.name || member.email || member.id}
                      </span>
                      {member.id === currentOwnerId ? (
                        <span className="text-xs text-muted-foreground">当前认领</span>
                      ) : member.id === myEmployeeId ? (
                        <span className="text-xs text-muted-foreground">自己</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
              {humanMembers.length === 0 && (
                <li className="px-3 py-4 text-center text-sm text-muted-foreground">暂无成员</li>
              )}
            </ul>

            <div className="mt-5 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setHandoffAgent(null)}
                className="px-3 py-1.5 text-sm rounded-md border border-input text-foreground hover:bg-muted"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {unbindBlocked && (
        <div className="fixed inset-0 z-[66] bg-black/30 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-card shadow-xl p-5">
            <h3 className="text-base font-semibold text-foreground">不可解绑</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              「{unbindBlocked.agent.name}」当前不可解除认领：
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-foreground">
              {unbindBlocked.blockers.map((blocker) => (
                <li key={blocker}>{getUnbindBlockerText(blocker)}</li>
              ))}
            </ul>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnbindBlocked(null)}
                className="px-3 py-1.5 text-sm rounded-md border border-input text-foreground hover:bg-muted"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={() => {
                  const agent = unbindBlocked.agent;
                  setUnbindBlocked(null);
                  setHandoffAgent(agent);
                }}
                className="px-3 py-1.5 text-sm rounded-md bg-primary-600 text-primary-foreground hover:bg-primary-700"
              >
                工作交接
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirm}
        title={confirmTitle}
        description={confirmDescription}
        confirmText={confirmText}
        variant={isSeedDelete || confirmAction?.kind === 'toggle' ? 'default' : 'danger'}
        loading={confirmLoading}
      />

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};

export default Agents;
