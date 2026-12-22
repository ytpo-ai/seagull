import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { Modal, Button } from '../ui';
import { agentService } from '../../services/agentService';
import { queryKeys, invalidate } from '../../lib/queryKeys';
import { useToast } from '../../hooks/useToast';
import { POSITION_OPTIONS } from './constants';
import type { Agent } from '../../types';

interface AssistantTemplateModalProps {
  agent: Agent;
  onClose: () => void;
  onChanged: () => void;
}

const getErrorMessage = (error: unknown, fallback: string): string => {
  const message = (error as any)?.response?.data?.message;
  return typeof message === 'string' && message ? message : fallback;
};

export const AssistantTemplateModal: React.FC<AssistantTemplateModalProps> = ({
  agent,
  onClose,
  onChanged,
}) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [currentScope, setCurrentScope] = useState<'global' | 'position' | undefined>(
    agent.assistantTemplateScope,
  );
  const [currentPosition, setCurrentPosition] = useState<string | undefined>(
    agent.assistantTemplatePosition,
  );

  useEffect(() => {
    setCurrentScope(agent.assistantTemplateScope);
    setCurrentPosition(agent.assistantTemplatePosition);
  }, [agent.id, agent.assistantTemplateScope, agent.assistantTemplatePosition]);

  const { data: occupancy, isLoading } = useQuery(queryKeys.employees.assistantTemplates, agentService.listAssistantTemplates);

  const setMutation = useMutation(
    ({ scope, position }: { scope: 'global' | 'position'; position?: string }) =>
      agentService.setAssistantTemplate(agent.id, { scope, position }),
    {
      onSuccess: (_data, variables) => {
        showToast('success', '助理模版设置成功');
        setCurrentScope(variables.scope);
        setCurrentPosition(variables.scope === 'position' ? variables.position : undefined);
        void invalidate.employees(queryClient);
        onChanged();
      },
      onError: (error) => showToast('error', getErrorMessage(error, '设置模版失败')),
    },
  );

  const clearMutation = useMutation(() => agentService.clearAssistantTemplate(agent.id), {
    onSuccess: () => {
      showToast('success', '已解绑模版');
      setCurrentScope(undefined);
      setCurrentPosition(undefined);
      void invalidate.employees(queryClient);
      onChanged();
    },
    onError: (error) => showToast('error', getErrorMessage(error, '解绑模版失败')),
  });

  const globalOccupiedByOther = !!occupancy?.global && occupancy.global.agentId !== agent.id;
  const positionOccupiedMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of occupancy?.positions || []) {
      if (item.agentId !== agent.id) {
        map.set(item.position, item.name);
      }
    }
    return map;
  }, [occupancy, agent.id]);

  const isBound = currentScope === 'global' || (currentScope === 'position' && !!currentPosition);
  const isMutating = setMutation.isLoading || clearMutation.isLoading;

  return (
    <Modal open onClose={onClose} title="设置助理模版" width="max-w-md">
      {isLoading ? (
        <p className="text-sm text-muted-foreground">加载中…</p>
      ) : (
        <div className="space-y-4">
          {isBound ? (
            <div className="rounded-lg border border-border bg-muted p-3">
              <p className="text-sm text-foreground">
                当前已设为
                {currentScope === 'global'
                  ? '「全局模版」'
                  : `「${POSITION_OPTIONS.find((p) => p.value === currentPosition)?.label || currentPosition}模版」`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">如需切换，请先解绑当前模版。</p>
            </div>
          ) : null}

          <div className="space-y-2">
            <div className="text-sm font-medium text-foreground">全局模版（仅 1 个）</div>
            {globalOccupiedByOther ? (
              <div className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
                已被「{occupancy!.global!.name}」占用，不可选
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setMutation.mutate({ scope: 'global' })}
                disabled={isBound || isMutating}
                className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                  isBound ? 'cursor-not-allowed opacity-50' : 'border-border hover:border-primary hover:bg-primary/5'
                }`}
              >
                设为全局模版
              </button>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium text-foreground">岗位模版（每岗位 1 个）</div>
            <div className="grid grid-cols-2 gap-2">
              {POSITION_OPTIONS.map((p) => {
                const occupiedName = positionOccupiedMap.get(p.value);
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setMutation.mutate({ scope: 'position', position: p.value })}
                    disabled={!!occupiedName || isBound || isMutating}
                    className={`rounded-md border px-3 py-2 text-left text-sm ${
                      occupiedName
                        ? 'border-border bg-muted text-muted-foreground'
                        : isBound
                          ? 'cursor-not-allowed opacity-50'
                          : 'border-border hover:border-primary hover:bg-primary/5'
                    }`}
                    title={occupiedName ? `已被「${occupiedName}」占用` : undefined}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-muted-foreground">如果全局或岗位已有模版，需先解绑已有模版后再绑定。</p>

          {isBound && (
            <div className="flex justify-end">
              <Button variant="danger" size="sm" loading={clearMutation.isLoading} onClick={() => clearMutation.mutate()}>
                解绑当前模版
              </Button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
