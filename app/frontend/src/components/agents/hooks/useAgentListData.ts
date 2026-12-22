import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { agentService } from '../../../services/agentService';
import type { AgentBusinessRole } from '../../../services/agentService';
import type { Agent } from '../../../types';
import { modelService } from '../../../services/modelService';
import { toolService } from '../../../services/toolService';
import { queryKeys, invalidate } from '../../../lib/queryKeys';
import type { AgentToolItem } from '../types';

export interface AgentListDataParams {
  projectIdFilter?: string;
  tierFilter?: string;
  searchKeyword?: string;
  sortBy?: string;
  page?: number;
  pageSize?: number;
}

export const useAgentListData = (params: AgentListDataParams = {}) => {
  const {
    projectIdFilter,
    tierFilter,
    searchKeyword,
    sortBy,
    page = 1,
    pageSize = 12,
  } = params;
  const queryClient = useQueryClient();

  const {
    data: agentsPage,
    isLoading,
    isFetching,
    error: agentsError,
    refetch: refetchAgents,
  } = useQuery(
    queryKeys.agents.paged([projectIdFilter, tierFilter, searchKeyword, sortBy, page, pageSize]),
    () =>
      agentService.getAgentsPaginated({
        projectId: projectIdFilter,
        keyword: searchKeyword,
        tier: tierFilter,
        sort: sortBy,
        page,
        pageSize,
      }),
    { keepPreviousData: true },
  );

  const agents = agentsPage?.items || [];
  const total = agentsPage?.total || 0;
  const totalPages = agentsPage?.totalPages || 1;

  const { data: availableModels } = useQuery(queryKeys.models.available, modelService.getAvailableModels);
  const { data: availableTools } = useQuery(queryKeys.tools.all, toolService.getTools);
  const { data: toolPermissionSets } = useQuery(queryKeys.roles.toolPermissionSets, agentService.getToolPermissionSets);
  const { data: businessRoles } = useQuery(queryKeys.roles.all, () => agentService.getRoles('all'));

  const roleMap = useMemo(() => {
    const map = new Map<string, AgentBusinessRole>();
    for (const role of businessRoles || []) {
      if (role?.id) {
        map.set(role.id, role);
      }
    }
    return map;
  }, [businessRoles]);

  // REQ-0200：变更后主动刷新列表（invalidate + 强制 refetch，修复编辑后列表不刷新）。
  const refreshAgents = () => {
    void invalidate.agents(queryClient);
    void invalidate.roles(queryClient);
    void queryClient.refetchQueries(queryKeys.agents.all);
  };

  const deleteAgentMutation = useMutation(agentService.deleteAgent, {
    onSuccess: refreshAgents,
  });

  const toggleAgentMutation = useMutation(
    ({ id, isActive }: { id: string; isActive: boolean }) => agentService.updateAgent(id, { isActive }),
    {
      onSuccess: refreshAgents,
    },
  );

  const updateAgentMutation = useMutation(
    ({ id, updates }: { id: string; updates: Partial<Agent> }) => agentService.updateAgent(id, updates),
    {
      onSuccess: refreshAgents,
    },
  );

  const createAgentMutation = useMutation(agentService.createAgent, {
    onSuccess: refreshAgents,
  });

  return {
    agents,
    isLoading,
    isFetching,
    agentsError,
    refetchAgents,
    total,
    totalPages,
    page,
    pageSize,
    availableModels: availableModels || [],
    availableTools: (availableTools || []) as AgentToolItem[],
    toolPermissionSets: toolPermissionSets || [],
    businessRoles: businessRoles || [],
    roleMap,
    deleteAgentMutation,
    toggleAgentMutation,
    updateAgentMutation,
    createAgentMutation,
  };
};
