import { useMemo } from 'react';
import { useQuery } from 'react-query';
import { useNavigate } from 'react-router-dom';
import { agentService } from '../../../services/agentService';
import type { AgentBusinessRole } from '../../../services/agentService';
import { providerService } from '../../../services/providerService';
import { getTierLabel } from '../../agents/utils';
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

  const role = useMemo(() => {
    const roleId = String(agentQuery.data?.roleId || '').trim();
    if (!roleId) return undefined;
    const roleCode = roleId.startsWith('role-') ? roleId.slice('role-'.length) : roleId;
    return roleMap.get(roleId) || roleMap.get(roleCode);
  }, [agentQuery.data?.roleId, roleMap]);

  const tierLabel = useMemo(() => {
    const rawTier = agentQuery.data?.tier || role?.tier;
    return rawTier ? getTierLabel(rawTier) : '';
  }, [agentQuery.data?.tier, role?.tier]);

  const channelName = useMemo(() => {
    const providerId = (agentQuery.data?.model as any)?.providerId;
    if (!providerId) return undefined;
    const provider = (providersQuery.data || []).find((p) => p.id === providerId || p._id === providerId);
    return provider?.name;
  }, [agentQuery.data?.model, providersQuery.data]);

  return {
    ...agentQuery,
    role,
    roleDisplayName,
    tierLabel,
    channelName,
    goBackToList: () => navigate('/agents'),
  };
};
