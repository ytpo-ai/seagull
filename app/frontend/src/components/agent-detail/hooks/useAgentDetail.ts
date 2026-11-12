import { useMemo } from 'react';
import { useQuery } from 'react-query';
import { useNavigate } from 'react-router-dom';
import { agentService } from '../../../services/agentService';
import type { AgentBusinessRole } from '../../../services/agentService';
import { providerService } from '../../../services/providerService';
import { AGENT_DETAIL_QUERY_KEYS } from '../constants';
import { resolveAgentRoleDisplayName } from '../utils';

export const useAgentDetail = (agentId: string) => {
  const navigate = useNavigate();

  const agentQuery = useQuery(
    AGENT_DETAIL_QUERY_KEYS.detail(agentId),
    () => agentService.getAgent(agentId),
    { enabled: !!agentId },
  );

  const rolesQuery = useQuery(
    AGENT_DETAIL_QUERY_KEYS.roles,
    () => agentService.getRoles('all'),
    { enabled: !!agentId },
  );

  const providersQuery = useQuery(
    'providers',
    providerService.list,
    { enabled: !!agentId },
  );

  const roleMap = useMemo(() => {
    const map = new Map<string, AgentBusinessRole>();
    for (const role of rolesQuery.data || []) {
      const roleId = String(role?.id || '').trim();
      const roleCode = String(role?.code || '').trim();
      if (roleId) {
        map.set(roleId, role);
      }
      if (roleCode) {
        map.set(roleCode, role);
      }
    }
    return map;
  }, [rolesQuery.data]);

  const roleDisplayName = useMemo(() => {
    return resolveAgentRoleDisplayName(agentQuery.data?.roleId, roleMap);
  }, [agentQuery.data?.roleId, roleMap]);

  const channelName = useMemo(() => {
    const providerId = (agentQuery.data?.model as any)?.providerId;
    if (!providerId) return undefined;
    const provider = (providersQuery.data || []).find((p) => p.id === providerId || p._id === providerId);
    return provider?.name;
  }, [agentQuery.data?.model, providersQuery.data]);

  return {
    ...agentQuery,
    roleDisplayName,
    channelName,
    goBackToList: () => navigate('/agents'),
  };
};
