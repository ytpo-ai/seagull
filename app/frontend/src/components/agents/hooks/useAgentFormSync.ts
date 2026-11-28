import { useCallback } from 'react';
import type { AgentBusinessRole, AgentToolPermissionSet } from '../../../services/agentService';
import type { AgentFormSyncInput, AgentFormSyncResult } from '../types';
import { buildDefaultIdentityPrompt, normalizeTier, shouldApplyNextDefault } from '../utils';

interface UseAgentFormSyncInput {
  businessRoles: AgentBusinessRole[];
  toolPermissionSets: AgentToolPermissionSet[];
}

export const useAgentFormSync = ({ businessRoles, toolPermissionSets }: UseAgentFormSyncInput) => {
  // [禁用] 基于角色的工具白名单：切换角色不再按角色过滤已选工具（工具直接分配给 bot）。
  // 保留 toolPermissionSets 入参以兼容调用方，但不再参与工具过滤。
  void toolPermissionSets;

  const getRoleCodeByRoleId = useCallback(
    (roleId: string) => {
      return (businessRoles.find((role) => role.id === roleId)?.code || '').trim();
    },
    [businessRoles],
  );

  const syncRoleChange = useCallback(
    (input: AgentFormSyncInput): AgentFormSyncResult => {
      const previousRole = businessRoles.find((role) => role.id === input.currentRoleId);
      const nextRole = businessRoles.find((role) => role.id === input.nextRoleId);

      const previousDefault = previousRole ? buildDefaultIdentityPrompt(input.agentName, previousRole) : undefined;
      const nextDefault = nextRole ? buildDefaultIdentityPrompt(input.agentName, nextRole) : '';
      const nextPrompt = shouldApplyNextDefault(input.currentSystemPrompt, previousDefault)
        ? (nextDefault || (input.emptyPromptFallback === 'empty' ? '' : input.currentSystemPrompt))
        : input.currentSystemPrompt;

      return {
        tier: normalizeTier(nextRole?.tier),
        systemPrompt: nextPrompt,
        // 原逻辑：按角色工具白名单过滤已选工具
        // selectedTools: input.currentSelectedTools.filter((toolId) => nextAllowedToolIds.has(toolId)),
        selectedTools: input.currentSelectedTools,
      };
    },
    [businessRoles],
  );

  return {
    getRoleCodeByRoleId,
    syncRoleChange,
  };
};
