import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircleIcon, LockClosedIcon, GlobeAltIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline';
import { useQuery } from 'react-query';
import { PromptTemplateRefPicker } from '../PromptTemplateRefPicker';
import type { AgentTestResult } from '../../services/agentService';
import { agentService } from '../../services/agentService';
import { apiKeyService } from '../../services/apiKeyService';
import type { ApiKey } from '../../services/apiKeyService';
import { providerService } from '../../services/providerService';
import projectService from '../../services/projectService';
import { skillService } from '../../services/skillService';
import type { AIModel, Project, PromptTemplateRef, Skill } from '../../types';
import { Sheet, ConfirmDialog } from '../ui';
import { useToast } from '../../hooks/useToast';
import Toast from '../Toast';
import { queryKeys } from '../../lib/queryKeys';
import { ModelTestPanel } from './ModelTestPanel';
import { useAgentFormSync } from './hooks/useAgentFormSync';
import { useAgentToolFilter } from './hooks/useAgentToolFilter';
import { normalizeReasoningEffort, REASONING_EFFORTS } from './reasoning';
import type { EditAgentModalProps } from './types';
import {
  filterAndSortModelsByApiKeys,
  formatModelPriceSummary,
  getRoleDisplayName,
  getTierLabel,
  getToolKey,
  getToolNamespaceDisplay,
  isProviderCompatible,
  normalizeTier,
} from './utils';

const arraysEqual = (a: string[] = [], b: string[] = []) => {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, index) => value === sortedB[index]);
};

const promptTemplateRefEqual = (a?: PromptTemplateRef, b?: PromptTemplateRef) => {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.scene === b.scene && a.role === b.role;
};

export const EditAgentModal: React.FC<EditAgentModalProps> = ({
  agent,
  availableModels,
  availableTools,
  toolPermissionSets,
  businessRoles,
  onClose,
  onSave,
  isLoading,
  isAdmin = false,
}) => {
  const { toast, showToast, clearToast } = useToast();
  const initialRoleTier = normalizeTier(businessRoles.find((role) => role.id === agent.roleId)?.tier);
  const initialAgentTier = normalizeTier(agent.tier || initialRoleTier);

  const [activeTab, setActiveTab] = useState<'basic' | 'model' | 'tools' | 'skills'>('basic');
  const [selectedModelId, setSelectedModelId] = useState(agent.model?.id || '');
  const [reasoningEffort, setReasoningEffort] = useState<string>(
    normalizeReasoningEffort(agent.model?.reasoning?.enabled ? agent.model.reasoning.effort : ''),
  );
  const [modelSearchKeyword, setModelSearchKeyword] = useState('');
  const [selectedProviderId, setSelectedProviderId] = useState((agent.model as any)?.providerId || '');
  const [selectedApiKeyId, setSelectedApiKeyId] = useState(agent.apiKeyId || '');
  const [selectedTools, setSelectedTools] = useState<string[]>(agent.tools || []);
  const [name, setName] = useState(agent.name || '');
  const [claimable, setClaimable] = useState(agent.claimable !== false);
  const [roleId, setRoleId] = useState(agent.roleId || '');
  const [projectId, setProjectId] = useState(agent.projectId || '');
  const [tier, setTier] = useState(initialAgentTier);
  const [systemPrompt, setSystemPrompt] = useState(agent.systemPrompt || '');
  const [promptTemplateRef, setPromptTemplateRef] = useState<PromptTemplateRef | undefined>(agent.promptTemplateRef);
  const [capabilitiesText, setCapabilitiesText] = useState((agent.capabilities || []).join(', '));
  const [testResult, setTestResult] = useState<AgentTestResult | null>(null);
  const [testedModelId, setTestedModelId] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [streamingResponse, setStreamingResponse] = useState('');
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(agent.skills || []);
  const [defaultActiveSkillIds, setDefaultActiveSkillIds] = useState<string[]>(agent.defaultActiveSkillIds || []);
  const [skillSearchKeyword, setSkillSearchKeyword] = useState('');
  const [skillTab, setSkillTab] = useState<'bound' | 'unbound'>('bound');
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [showPromptPicker, setShowPromptPicker] = useState(false);

  const { data: apiKeys = [] } = useQuery<ApiKey[]>(queryKeys.apiKeys.all, () => apiKeyService.getAllApiKeys());
  const { data: activeProviders = [] } = useQuery(queryKeys.providers.active, providerService.listActive);
  const { data: skills = [] } = useQuery<Skill[]>(queryKeys.skills.active, () => skillService.getSkills({ status: 'active' }));
  const { data: projects = [] } = useQuery<Project[]>(queryKeys.projects.all, projectService.getProjects);
  const projectNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const project of projects) {
      if (project?.id) map.set(project.id, project.name);
    }
    return map;
  }, [projects]);

  const getSkillScopeLabel = (skill: Skill): string => {
    const skillProjectId = String(skill.projectId || '').trim();
    if (!skillProjectId) return '全局';
    return projectNameMap.get(skillProjectId) || '项目';
  };

  const selectedProvider = activeProviders.find((p) => p.id === selectedProviderId);

  // 模型 id → 内部渠道名（Provider 名称）映射，用于模型选项「内部渠道」展示（REQ-0201）。
  const modelChannelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const provider of activeProviders) {
      for (const modelId of provider.supportedModels || []) {
        if (!map.has(modelId)) map.set(modelId, provider.name);
      }
    }
    return map;
  }, [activeProviders]);

  const getModelChannelName = (model: AIModel): string => {
    if (selectedProvider) return selectedProvider.name;
    return modelChannelMap.get(model.id) || model.provider;
  };

  // 渠道驱动的模型过滤：选择了渠道则按渠道 supportedModels 过滤，否则回退到 API Key 过滤
  const selectableModels = useMemo(() => {
    if (selectedProviderId) {
      const channelModels = activeProviders.find((p) => p.id === selectedProviderId)?.supportedModels || [];
      return availableModels.filter((m) => channelModels.includes(m.id));
    }
    return filterAndSortModelsByApiKeys(availableModels, apiKeys);
  }, [availableModels, apiKeys, activeProviders, selectedProviderId]);
  const selectedModel = selectableModels.find((m) => m.id === selectedModelId);
  // 模型库量级大（全量同步 models.dev），下拉只渲染前 100 条，靠搜索定位
  const displayModels = useMemo(() => {
    const q = modelSearchKeyword.trim().toLowerCase();
    const filtered = q
      ? selectableModels.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q) ||
            (m.model || '').toLowerCase().includes(q),
        )
      : selectableModels;
    return { models: filtered.slice(0, 100), truncated: filtered.length > 100 };
  }, [selectableModels, modelSearchKeyword]);
  const filteredApiKeys = apiKeys.filter((key) => {
    if (!selectedModel?.provider || !key?.provider) return false;
    return isProviderCompatible(selectedModel.provider, key.provider) && key.isActive !== false;
  });

  const skillMatchesKeyword = useMemo(() => {
    const keyword = skillSearchKeyword.trim().toLowerCase();
    return (skill: Skill): boolean => {
      if (!keyword) return true;
      const haystack = [skill.name, skill.description, skill.slug, skill.category, ...(skill.tags || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(keyword);
    };
  }, [skillSearchKeyword]);

  const boundSkills = useMemo(
    () => skills.filter((skill) => selectedSkillIds.includes(skill.id) && skillMatchesKeyword(skill)),
    [skills, selectedSkillIds, skillMatchesKeyword],
  );

  const unboundSkills = useMemo(() => {
    const botProjectId = String(projectId || '').trim();
    return skills.filter((skill) => {
      if (selectedSkillIds.includes(skill.id)) return false;
      if (!skillMatchesKeyword(skill)) return false;
      const skillProjectId = String(skill.projectId || '').trim();
      // 待选仅加载「全局 + bot 所属项目」的 skill，过滤掉其他项目 skill（REQ-0202）
      return !skillProjectId || skillProjectId === botProjectId;
    });
  }, [skills, selectedSkillIds, skillMatchesKeyword, projectId]);

  const parsedCapabilities = useMemo(() => {
    return capabilitiesText
      .split(',')
      .map((cap) => cap.trim())
      .filter(Boolean);
  }, [capabilitiesText]);

  const { getRoleCodeByRoleId, syncRoleChange } = useAgentFormSync({ businessRoles, toolPermissionSets });
  const selectedRoleCode = getRoleCodeByRoleId(roleId);
  const {
    toolNamespaceFilter,
    setToolNamespaceFilter,
    allowedToolIds,
    namespaceOptions,
    groupedTools,
  } = useAgentToolFilter({ availableTools, toolPermissionSets, selectedRoleCode });

  // [禁用] 基于角色的工具白名单：不再计算「不在角色白名单内」的历史工具。
  // const invalidSelectedTools = selectedTools.filter((toolId) => !allowedToolIds.has(toolId));

  const hasChanges =
    selectedModelId !== (agent.model?.id || '') ||
    selectedProviderId !== ((agent.model as any)?.providerId || '') ||
    reasoningEffort !==
      normalizeReasoningEffort(agent.model?.reasoning?.enabled ? agent.model.reasoning.effort : '') ||
    selectedApiKeyId !== (agent.apiKeyId || '') ||
    projectId !== (agent.projectId || '') ||
    !arraysEqual(selectedTools, agent.tools || []) ||
    name.trim() !== (agent.name || '').trim() ||
    (isAdmin && claimable !== (agent.claimable !== false)) ||
    roleId.trim() !== (agent.roleId || '').trim() ||
    tier !== initialAgentTier ||
    systemPrompt.trim() !== (agent.systemPrompt || '').trim() ||
    !promptTemplateRefEqual(promptTemplateRef, agent.promptTemplateRef) ||
    !arraysEqual(parsedCapabilities, agent.capabilities || []) ||
    !arraysEqual(selectedSkillIds, agent.skills || []) ||
    !arraysEqual(defaultActiveSkillIds, agent.defaultActiveSkillIds || []);

  useEffect(() => {
    setSelectedTools((prev) => prev.filter((toolId) => allowedToolIds.has(toolId)));
  }, [allowedToolIds]);

  useEffect(() => {
    if (selectableModels.length === 0) {
      if (selectedModelId) setSelectedModelId('');
      if (selectedApiKeyId) setSelectedApiKeyId('');
      return;
    }

    const modelIsSelectable = selectableModels.some((model) => model.id === selectedModelId);
    if (modelIsSelectable) return;

    setSelectedModelId(selectableModels[0].id);
    if (selectedApiKeyId) {
      setSelectedApiKeyId('');
    }
  }, [selectableModels, selectedModelId, selectedApiKeyId]);

  useEffect(() => {
    if (!selectedApiKeyId) return;
    const matched = filteredApiKeys.some((key) => key.id === selectedApiKeyId);
    if (!matched) {
      setSelectedApiKeyId('');
    }
  }, [filteredApiKeys, selectedApiKeyId]);

  const handleEditRoleChange = (nextRoleId: string) => {
    const synced = syncRoleChange({
      nextRoleId,
      currentRoleId: roleId,
      agentName: name,
      currentSystemPrompt: systemPrompt,
      currentSelectedTools: selectedTools,
      emptyPromptFallback: 'empty',
    });
    setRoleId(nextRoleId);
    setTier(synced.tier);
    setSystemPrompt(synced.systemPrompt);
    setSelectedTools(synced.selectedTools);
  };

  const handleClose = () => {
    if (hasChanges && !isLoading) {
      setDiscardConfirmOpen(true);
      return;
    }
    onClose();
  };

  const handleSave = () => {
    if (!selectedModel) {
      showToast('error', '请选择一个模型');
      setActiveTab('model');
      return;
    }
    if (!name.trim()) {
      showToast('error', 'Agent 名称不能为空');
      setActiveTab('basic');
      return;
    }
    if (!roleId.trim()) {
      showToast('error', '角色不能为空');
      setActiveTab('basic');
      return;
    }
    const selectedAllowedTools = selectedTools.filter((toolId) => allowedToolIds.has(toolId));

    const model = {
      ...selectedModel,
      ...(selectedProviderId ? { providerId: selectedProviderId } : {}),
    };
    if (reasoningEffort) {
      model.reasoning = {
        enabled: true,
        effort: reasoningEffort as NonNullable<AIModel['reasoning']>['effort'],
        ...(selectedModel.reasoning?.verbosity ? { verbosity: selectedModel.reasoning.verbosity } : {}),
      };
    }

    onSave({
      model,
      apiKeyId: selectedApiKeyId || undefined,
      projectId: projectId.trim(),
      tools: selectedAllowedTools,
      name: name.trim(),
      ...(isAdmin ? { claimable } : {}),
      roleId: roleId.trim(),
      tier,
      systemPrompt: systemPrompt.trim(),
      promptTemplateRef,
      capabilities: parsedCapabilities,
      skills: selectedSkillIds,
      defaultActiveSkillIds: defaultActiveSkillIds.filter((id) => selectedSkillIds.includes(id)),
    });
  };

  const handleTest = async () => {
    if (!selectedModel) return;
    const agentId = agent.id;
    if (!agentId) {
      setTestResult({
        success: false,
        error: 'AgentBot ID 无效，无法测试',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    setIsTesting(true);
    setStreamingResponse('');
    setTestResult(null);

    try {
      const result = await agentService.testAgentStream(
        agentId,
        { model: selectedModel, apiKeyId: selectedApiKeyId || undefined, providerId: selectedProviderId || undefined },
        {
          onStart: () => setStreamingResponse(''),
          onChunk: (_chunk, fullText) => setStreamingResponse(fullText),
          onDone: (fullText) => setStreamingResponse(fullText),
        },
      );
      setTestedModelId(selectedModel.id);
      setTestResult(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : '模型测试超时或失败';
      setTestedModelId(selectedModel.id);
      setTestResult({
        success: false,
        error: message,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <Sheet
      open
      onClose={handleClose}
      title="编辑 Agent"
      size="wide"
      footer={
        <div className="flex justify-end gap-3">
          <button
            onClick={handleClose}
            className="px-4 py-2 border border-input rounded-md text-foreground hover:bg-muted"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            disabled={isLoading || !hasChanges}
            className="px-4 py-2 bg-primary-600 text-primary-foreground rounded-md hover:bg-primary-700 disabled:opacity-50"
          >
            {isLoading ? '保存中...' : '保存变更'}
          </button>
        </div>
      }
    >
      <p className="text-sm text-muted-foreground">
        当前编辑对象：<span className="font-medium text-foreground">{agent.name}</span>
      </p>

      <div className="mt-4 border-b border-border mb-5">
          <nav className="-mb-px flex space-x-6">
            <button
              onClick={() => setActiveTab('basic')}
              className={`py-2 text-sm font-medium border-b-2 ${
                activeTab === 'basic'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              基本信息
            </button>
            <button
              onClick={() => setActiveTab('model')}
              className={`py-2 text-sm font-medium border-b-2 ${
                activeTab === 'model'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              模型设置
            </button>
            <button
              onClick={() => setActiveTab('tools')}
              className={`py-2 text-sm font-medium border-b-2 ${
                activeTab === 'tools'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              工具设置
            </button>
            <button
              onClick={() => setActiveTab('skills')}
              className={`py-2 text-sm font-medium border-b-2 ${
                activeTab === 'skills'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              技能设置
            </button>
          </nav>
        </div>

        {activeTab === 'model' && (
          <div className="space-y-5">
            <div className="p-4 bg-muted rounded-lg">
              <p className="text-sm text-muted-foreground mb-1">当前模型</p>
              <div className="flex items-center">
                <span className="font-medium text-foreground">{agent.model?.name}</span>
                <span className="ml-2 inline-flex items-center rounded bg-muted px-2 py-0.5 text-xs text-foreground">
                  {agent.model?.provider}
                </span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {(agent.model as any)?.providerId
                  ? `渠道: ${activeProviders.find((p) => p.id === (agent.model as any).providerId)?.name || '未知渠道'}`
                  : '未绑定渠道'}
                {' · '}
                当前密钥: {agent.apiKeyId ? 'Agent 绑定密钥' : ((agent.model as any)?.providerId ? '渠道 Key' : '系统默认密钥')}
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                <GlobeAltIcon className="h-4 w-4 inline mr-1" />
                渠道
              </label>
              <select
                value={selectedProviderId}
                onChange={(e) => {
                  setSelectedProviderId(e.target.value);
                  setSelectedModelId('');
                  setSelectedApiKeyId('');
                  setTestResult(null);
                  setStreamingResponse('');
                }}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="">自动匹配（基于 API Key）</option>
                {activeProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}（{provider.supportedModels.length} 个模型）
                  </option>
                ))}
              </select>
              {selectedProvider && (
                <p className="mt-1 text-xs text-info">
                  已选择渠道：{selectedProvider.name}，仅显示该渠道支持的模型
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">选择模型 <span className="text-destructive">*</span></label>
              <input
                type="text"
                value={modelSearchKeyword}
                onChange={(e) => setModelSearchKeyword(e.target.value)}
                placeholder="搜索模型名称 / ID（模型库较大，请输入关键词）"
                className="mb-2 block w-full border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              />
              <select
                value={selectedModelId}
                onChange={(e) => {
                  setSelectedModelId(e.target.value);
                  setTestResult(null);
                  setTestedModelId(null);
                  setStreamingResponse('');
                }}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="">请选择模型...</option>
                {displayModels.models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {getModelChannelName(model)}/{model.name}-{formatModelPriceSummary(model)}
                  </option>
                ))}
              </select>
              {displayModels.truncated && (
                <p className="mt-1 text-xs text-muted-foreground">
                  已显示前 100 个匹配模型，请输入关键词缩小范围。
                </p>
              )}
              {selectableModels.length === 0 && (
                <p className="mt-2 text-sm text-warning">
                  当前没有已配置 API Key 的供应商可用，请先在 API Key 管理中启用供应商密钥。
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-2">默认推理等级</label>
              <select
                value={reasoningEffort}
                onChange={(e) => {
                  setReasoningEffort(e.target.value);
                  setTestResult(null);
                  setStreamingResponse('');
                }}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="">跟随模型（使用模型库默认）</option>
                {REASONING_EFFORTS.map((effort) => (
                  <option key={effort} value={effort}>
                    {effort}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                覆盖该 bot 所选模型的默认推理档位；「跟随模型」时沿用模型库自身的 reasoning 配置。
              </p>
            </div>

            {selectedModel && (
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  <LockClosedIcon className="h-4 w-4 inline mr-1" />
                  选择 API 密钥
                  <span className="text-xs text-muted-foreground ml-1">(可选，默认使用系统密钥)</span>
                </label>
                <select
                  value={selectedApiKeyId}
                  onChange={(e) => {
                    setSelectedApiKeyId(e.target.value);
                    setTestResult(null);
                    setStreamingResponse('');
                  }}
                  className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value="">{selectedProviderId ? '使用渠道 Key（默认）' : '使用系统默认密钥'}</option>
                  {filteredApiKeys.map((key) => {
                    const keyId = key.id;
                    const masked = key.keyMasked || '****';
                    return (
                      <option key={keyId} value={keyId}>
                        {masked} ({key.provider})
                      </option>
                    );
                  })}
                </select>
                {filteredApiKeys.length === 0 && (
                  <p className="mt-2 text-sm text-warning">
                    {selectedProviderId
                      ? '未找到匹配的自定义 API 密钥，将使用渠道 Key'
                      : `未找到 ${selectedModel.provider} 的可用密钥，将使用系统默认配置`}
                  </p>
                )}
              </div>
            )}

            {selectedModel && (
              <div className="p-4 bg-info/10 border border-info/20 rounded-lg">
                <div className="flex items-center mb-3">
                  <CheckCircleIcon className="h-5 w-5 text-info mr-2" />
                  <span className="font-medium text-info">模型信息</span>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-info">模型名称:</span>
                    <span className="font-medium text-info">{selectedModel.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-info">提供商:</span>
                    <span className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-xs text-foreground">
                      {selectedModel.provider}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-info">Max Tokens:</span>
                    <span className="font-medium">{selectedModel.maxTokens.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-info">Temperature:</span>
                    <span className="font-medium">{selectedModel.temperature}</span>
                  </div>
                </div>
              </div>
            )}

            <ModelTestPanel
              selectedModel={selectedModel}
              selectedModelId={selectedModelId}
              testResult={testResult}
              testedModelId={testedModelId}
              isTesting={isTesting}
              streamingResponse={streamingResponse}
              onTest={handleTest}
            />
          </div>
        )}

        {activeTab === 'tools' && (
          <div className="space-y-3">
            {/* [禁用] 历史工具不在角色白名单提示（基于角色的工具白名单已禁用）
            {invalidSelectedTools.length > 0 && (
              <div className="p-3 rounded-md border border-warning/30 bg-warning/10 text-warning text-xs">
                发现 {invalidSelectedTools.length} 个历史工具不在当前角色白名单中，保存时将自动移除。
              </div>
            )}
            */}
            <p className="text-xs text-muted-foreground">
              工具分配即授权：勾选工具后该 bot 即可调用，无需再单独配置工具执行权限。
            </p>
            <div className="mb-2">
              <select
                value={toolNamespaceFilter}
                onChange={(e) => setToolNamespaceFilter(e.target.value)}
                className="border border-input rounded-md px-2 py-1.5 text-xs w-full"
              >
                <option value="">全部 Namespace</option>
                {namespaceOptions.map((namespace) => (
                  <option key={namespace} value={namespace}>{getToolNamespaceDisplay(namespace)}</option>
                ))}
              </select>
            </div>
            <div className="max-h-[58vh] overflow-y-auto border border-border rounded-md p-3 space-y-2">
              {groupedTools.map((group) => (
                <div key={group.namespace} className="space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{getToolNamespaceDisplay(group.namespace)}</p>
                  {group.items.map((tool) => {
                    const toolId = getToolKey(tool);
                    const checked = selectedTools.includes(toolId);
                    return (
                      <label key={toolId} className="block border border-border rounded-md p-2 hover:bg-muted">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-medium text-foreground">{tool.name}</p>
                            {tool.description && <p className="text-xs text-muted-foreground mt-0.5">{tool.description}</p>}
                            <p className="text-xs text-muted-foreground mt-0.5">ID: {toolId}</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedTools((prev) => (
                                e.target.checked ? [...prev, toolId] : prev.filter((id) => id !== toolId)
                              ));
                            }}
                            className="h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500 mt-1"
                          />
                        </div>
                      </label>
                    );
                  })}
                </div>
              ))}
              {groupedTools.length === 0 && (
                <p className="text-xs text-muted-foreground">暂无可配置工具</p>
              )}
            </div>
            {/* [禁用] 白名单模式：仅可选择当前角色工具权限集中的工具子集。 */}
            <p className="text-xs text-muted-foreground">工具直接分配给 Bot，不再经过角色授权。</p>
          </div>
        )}

        {activeTab === 'skills' && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              将 Skill 绑定到该 Agent 的绑定池（运行时可检索激活）；「选为默认」的 Skill 会常驻注入全文（仅对已绑定的 Skill 生效）。
            </p>

            <div className="relative">
              <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={skillSearchKeyword}
                onChange={(e) => setSkillSearchKeyword(e.target.value)}
                placeholder="搜索 Skill（名称 / 描述 / slug / 分类 / 标签）"
                className="w-full rounded-md border border-input py-2 pl-9 pr-3 text-sm text-foreground focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>

            <div className="flex items-center gap-4 border-b border-border">
              <button
                type="button"
                onClick={() => setSkillTab('bound')}
                className={`py-2 text-sm font-medium border-b-2 ${
                  skillTab === 'bound'
                    ? 'border-primary-600 text-primary-600'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                已绑（{boundSkills.length}）
              </button>
              <button
                type="button"
                onClick={() => setSkillTab('unbound')}
                className={`py-2 text-sm font-medium border-b-2 ${
                  skillTab === 'unbound'
                    ? 'border-primary-600 text-primary-600'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                待选（{unboundSkills.length}）
              </button>
            </div>

            <div className="max-h-[58vh] overflow-y-auto border border-border rounded-md p-3 space-y-2">
              {skillTab === 'bound' ? (
                boundSkills.length === 0 ? (
                  <p className="text-xs text-muted-foreground">暂无已绑定的 Skill</p>
                ) : (
                  boundSkills.map((skill) => {
                    const defaultActive = defaultActiveSkillIds.includes(skill.id);
                    return (
                      <div key={skill.id} className="border border-border rounded-md p-2 hover:bg-muted">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">{skill.name}</p>
                            {skill.description && <p className="text-xs text-muted-foreground mt-0.5">{skill.description}</p>}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setDefaultActiveSkillIds((prev) =>
                                  defaultActive ? prev.filter((id) => id !== skill.id) : [...prev, skill.id],
                                )
                              }
                              className={`rounded-md border px-2 py-1 text-xs ${
                                defaultActive
                                  ? 'border-success/30 bg-success/10 text-success hover:bg-success/20'
                                  : 'border-input text-foreground hover:bg-muted'
                              }`}
                            >
                              {defaultActive ? '取消默认' : '选为默认'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSkillIds((prev) => prev.filter((id) => id !== skill.id));
                                setDefaultActiveSkillIds((prev) => prev.filter((id) => id !== skill.id));
                              }}
                              className="rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1 text-xs text-destructive hover:bg-destructive/20"
                            >
                              解绑
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )
              ) : unboundSkills.length === 0 ? (
                <p className="text-xs text-muted-foreground">暂无可选的 Skill</p>
              ) : (
                unboundSkills.map((skill) => (
                  <div key={skill.id} className="border border-border rounded-md p-2 hover:bg-muted">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <span className="truncate">{skill.name}</span>
                          <span className="shrink-0 inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {getSkillScopeLabel(skill)}
                          </span>
                        </p>
                        {skill.description && <p className="text-xs text-muted-foreground mt-0.5">{skill.description}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedSkillIds((prev) => (prev.includes(skill.id) ? prev : [...prev, skill.id]))
                        }
                        className="shrink-0 inline-flex items-center justify-center rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        title="绑定"
                        aria-label="绑定"
                      >
                        <PlusIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'basic' && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Agent 名称 <span className="text-destructive">*</span></label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                placeholder="例如: 智能助手"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">所属项目</label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="">全局（无项目）</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </select>
              {agent.projectId && (
                <p className="mt-1 text-xs text-muted-foreground">
                  该 Bot 已绑定项目，改为其他项目前需先选择「全局（无项目）」解绑。
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">角色 <span className="text-destructive">*</span></label>
              <select
                value={roleId}
                onChange={(e) => handleEditRoleChange(e.target.value)}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="">选择角色...</option>
                {businessRoles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {getRoleDisplayName(role)}（{getTierLabel(role.tier)}）
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">层级 Tier <span className="text-destructive">*</span></label>
              <select
                value={tier}
                onChange={(e) => setTier(normalizeTier(e.target.value))}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="core_kernel">高管层</option>
                <option value="manager">经理层</option>
                <option value="executor">执行层</option>
                <option value="intern">实习生</option>
              </select>
              <p className="mt-1 text-xs text-muted-foreground">建议与角色默认层级保持一致；不一致会被后端校验拒绝。</p>
            </div>

            {isAdmin && (
              <div className="flex items-start justify-between gap-3 rounded-md border border-border px-3 py-2.5">
                <div>
                  <label className="block text-sm font-medium text-foreground">是否可认领</label>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    关闭后该 Bot 不可被成员认领（仅管理员可在管理页编辑）。
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={claimable}
                  onClick={() => setClaimable((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 ${
                    claimable ? 'bg-primary-600' : 'bg-gray-200'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition ${
                      claimable ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">能力集 (逗号分隔)</label>
              <input
                type="text"
                value={capabilitiesText}
                onChange={(e) => setCapabilitiesText(e.target.value)}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                placeholder="例如: 文本生成, 代码编写, 数据分析"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-sm font-medium text-foreground">Prompt</label>
                <button
                  type="button"
                  onClick={() => setShowPromptPicker(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input px-2.5 py-1 text-xs text-foreground hover:bg-muted"
                >
                  从模版库导入
                </button>
              </div>
              <textarea
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500 font-mono text-sm"
                rows={6}
                placeholder="定义Agent的行为和角色..."
              />
            </div>

          </div>
        )}

      {showPromptPicker && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-lg rounded-lg border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h3 className="text-base font-semibold text-foreground">从模版库导入 Prompt</h3>
              <button
                onClick={() => setShowPromptPicker(false)}
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                关闭
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto p-5">
              <PromptTemplateRefPicker
                value={promptTemplateRef}
                onChange={setPromptTemplateRef}
                onApplyTemplate={({ content }) => {
                  setSystemPrompt(content);
                  setShowPromptPicker(false);
                }}
                helperText="仅用于填充 Prompt 文本，不会在 Agent 上保存模板绑定关系。"
              />
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={discardConfirmOpen}
        onClose={() => setDiscardConfirmOpen(false)}
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          onClose();
        }}
        title="放弃未保存的变更？"
        description="当前存在未保存的修改，关闭后将丢失。"
        confirmText="放弃变更"
        variant="danger"
      />

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </Sheet>
  );
};
