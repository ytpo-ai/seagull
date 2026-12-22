import React, { useMemo, useState } from 'react';
import { useQuery } from 'react-query';
import { queryKeys } from '../../lib/queryKeys';
import { ChevronDownIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { Agent, Skill, Tool } from '../../types';
import { skillService } from '../../services/skillService';
import { toolService } from '../../services/toolService';
import { modelService } from '../../services/modelService';
import { Badge } from '../ui';
import { POSITION_OPTIONS } from '../agents/constants';
import { formatReasoningEffortLabel } from '../agents/reasoning';
import { extractDailyCostBudgetLimit, getToolKey, getToolNamespace, getToolNamespaceDisplay } from '../agents/utils';

const POSITION_LABEL_MAP: Record<string, string> = POSITION_OPTIONS.reduce<Record<string, string>>((acc, option) => {
  acc[option.value] = option.label;
  return acc;
}, {});

const EMPTY_VALUE = <span className="text-muted-foreground">未配置</span>;

const renderValue = (value?: React.ReactNode) => {
  if (value === undefined || value === null || value === '') {
    return EMPTY_VALUE;
  }
  return value;
};

interface FieldProps {
  label: string;
  children?: React.ReactNode;
  fullWidth?: boolean;
}

const Field: React.FC<FieldProps> = ({ label, children, fullWidth }) => (
  <div className={fullWidth ? 'sm:col-span-2' : undefined}>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-1 break-words text-sm text-foreground">{renderValue(children)}</dd>
  </div>
);

const Section: React.FC<{ title: string; description?: string; children: React.ReactNode }> = ({
  title,
  description,
  children,
}) => (
  <section className="rounded-xl border border-border bg-card p-5">
    <div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
    </div>
    <div className="mt-4">{children}</div>
  </section>
);

const EmptyHint: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
    {children}
  </p>
);

const PROTOCOL_LABELS: Record<string, string> = {
  'anthropic-messages': 'Anthropic Messages',
  'openai-responses': 'OpenAI Responses',
  'chat-completions': 'OpenAI Chat Completions',
};

interface BasicInfoTabProps {
  agent: Agent;
  roleName: string;
  tierLabel: string;
  channelName?: string;
  channelProtocols?: string[];
}

/**
 * Bot 详情页「基础信息」：只读展示该 Bot 的模型、技能、工具与基础设置。
 * 全部数据来自 `GET /agents/:id`，名称解析复用列表页已缓存的 tools / skills / api-keys 查询。
 */
export const BasicInfoTab: React.FC<BasicInfoTabProps> = ({ agent, roleName, tierLabel, channelName, channelProtocols }) => {
  const [showPrompt, setShowPrompt] = useState(false);

  const { data: tools = [] } = useQuery<Tool[]>(queryKeys.tools.all, toolService.getTools);
  const { data: skills = [] } = useQuery<Skill[]>(queryKeys.skills.all, () => skillService.getSkills());
  const { data: deprecatedModels = [] } = useQuery(queryKeys.models.deprecated, modelService.getDeprecatedModels, {
    staleTime: 5 * 60 * 1000,
  });

  const toolMap = useMemo(() => {
    const map = new Map<string, Tool>();
    for (const tool of tools) {
      const key = getToolKey(tool);
      if (key) map.set(key, tool);
      if (tool.id) map.set(String(tool.id), tool);
      if (tool.toolId) map.set(String(tool.toolId), tool);
    }
    return map;
  }, [tools]);

  const skillMap = useMemo(() => {
    const map = new Map<string, Skill>();
    for (const skill of skills) {
      if (skill.id) map.set(String(skill.id), skill);
    }
    return map;
  }, [skills]);

  const boundSkills = useMemo(() => agent.skills || [], [agent.skills]);
  const defaultActiveSkillIds = useMemo(() => new Set(agent.defaultActiveSkillIds || []), [agent.defaultActiveSkillIds]);
  const boundTools = useMemo(() => agent.tools || [], [agent.tools]);
  const dailyCostLimit = extractDailyCostBudgetLimit(agent.config as Record<string, unknown> | undefined);
  const positionLabel = agent.position ? POSITION_LABEL_MAP[agent.position] || agent.position : '';
  const promptText = (agent.systemPrompt || '').trim();

  const isModelDeprecated = useMemo(() => {
    const provider = String(agent.model?.provider || '').toLowerCase();
    const model = String(agent.model?.model || '').toLowerCase();
    if (!provider || !model) return false;
    return deprecatedModels.some((m) => m.provider === provider && m.model === model);
  }, [deprecatedModels, agent.model]);

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Section title="基础设置" description="Bot 的身份、层级、能力集与 Prompt 配置。">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Field label="名称">{agent.name}</Field>
          <Field label="工号">{agent.no}</Field>
          <Field label="角色 / 职级">
            {roleName} - {tierLabel}
          </Field>
          <Field label="岗位">{positionLabel}</Field>
          <Field label="创建时间">
            {agent.createdAt ? new Date(agent.createdAt).toLocaleString('zh-CN') : ''}
          </Field>
          <Field label="能力集" fullWidth>
            {agent.capabilities?.length ? agent.capabilities.join('、') : ''}
          </Field>
          <Field label="Prompt" fullWidth>
            {promptText ? (
              <div>
                <button
                  type="button"
                  onClick={() => setShowPrompt((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
                >
                  <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${showPrompt ? 'rotate-180' : ''}`} />
                  {showPrompt ? '收起 Prompt' : `查看 Prompt（${promptText.length} 字）`}
                </button>
                {showPrompt && (
                  <pre className="mt-2 max-h-64 whitespace-pre-wrap overflow-y-auto rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-foreground">
                    {promptText}
                  </pre>
                )}
              </div>
            ) : undefined}
          </Field>
        </dl>
      </Section>

      <Section title="模型" description="推理模型、渠道与额度配置。">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Field label="模型名称">{agent.model?.name}</Field>
          <Field label="模型 ID">{agent.model?.model}</Field>
          <Field label="推理等级">{formatReasoningEffortLabel(agent.model?.reasoning?.enabled, agent.model?.reasoning?.effort)}</Field>
          <Field label="渠道">{channelName}</Field>
          <Field label="支持的协议">{channelProtocols === undefined || channelProtocols.length === 0 ? undefined : channelProtocols.map((p) => PROTOCOL_LABELS[p] ?? p).join(' / ')}</Field>
          <Field label="每日 Cost 额度">{dailyCostLimit ? `$${dailyCostLimit}` : '未设置'}</Field>
        </dl>
        {isModelDeprecated && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
            <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <div>
              <p className="font-medium">模型已废弃</p>
              <p className="mt-0.5">该 Bot 正在使用已废弃模型「{agent.model?.name}」，建议更换为当前可用模型。</p>
            </div>
          </div>
        )}
      </Section>

      <Section title="技能" description={`已绑定 ${boundSkills.length} 个技能，标记「默认」的技能常驻注入。`}>
        {boundSkills.length === 0 ? (
          <EmptyHint>尚未绑定技能，可在「编辑」中从技能库选择。</EmptyHint>
        ) : (
          <ul className="divide-y divide-border">
            {boundSkills.map((skillId) => {
              const skill = skillMap.get(String(skillId));
              const tags = Array.isArray(skill?.tags) ? skill.tags.filter(Boolean) : [];
              return (
                <li key={String(skillId)} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">{skill?.name || '已下线技能'}</p>
                    {skill?.description && (
                      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{skill.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {tags.length > 0 && (
                      <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {tags.join(' / ')}
                      </span>
                    )}
                    {defaultActiveSkillIds.has(String(skillId)) && <Badge variant="success">默认</Badge>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="工具" description={`已绑定 ${boundTools.length} 个工具，按命名空间分组展示。`}>
        {boundTools.length === 0 ? (
          <EmptyHint>尚未绑定工具，可在「编辑」中从工具库选择。</EmptyHint>
        ) : (
          <ul className="divide-y divide-border">
            {boundTools.map((toolId) => {
              const tool = toolMap.get(String(toolId));
              return (
                <li key={String(toolId)} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">{tool?.name || '已下线工具'}</p>
                    {tool?.description && (
                      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{tool.description}</p>
                    )}
                  </div>
                  {tool && <Badge variant="neutral">{getToolNamespaceDisplay(getToolNamespace(tool))}</Badge>}
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
};
