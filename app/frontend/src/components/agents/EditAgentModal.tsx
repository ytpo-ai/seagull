import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircleIcon, LockClosedIcon, GlobeAltIcon, MagnifyingGlassIcon, ChevronDownIcon } from '@heroicons/react/24/outline';
import { useQuery } from 'react-query';
import { PromptTemplateRefPicker } from '../PromptTemplateRefPicker';
import type { AgentTestResult } from '../../services/agentService';
import { agentService } from '../../services/agentService';
import { apiKeyService } from '../../services/apiKeyService';
import type { ApiKey } from '../../services/apiKeyService';
import { providerService } from '../../services/providerService';
import { skillService } from '../../services/skillService';
import type { PromptTemplateRef, Skill } from '../../types';
import { Sheet, ConfirmDialog } from '../ui';
import { useToast } from '../../hooks/useToast';
import Toast from '../Toast';
import { ModelTestPanel } from './ModelTestPanel';
import { useAgentFormSync } from './hooks/useAgentFormSync';
import { useAgentToolFilter } from './hooks/useAgentToolFilter';
import type { EditAgentModalProps } from './types';
import { POSITION_OPTIONS } from './constants';
import {
  buildAutoGrantedPermissions,
  extractDailyCostBudgetLimit,
  filterAndSortModelsByApiKeys,
  formatModelPriceSummary,
  getRoleDisplayName,
  getTierLabel,
  getToolKey,
  getToolNamespaceDisplay,
  getToolRequiredPermissionIds,
  isProviderCompatible,
  normalizeTier,
  parseConfigText,
  prettyConfigText,
  upsertDailyCostBudget,
  validateDailyCostBudgetConflict,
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

const getErrorMessage = (error: unknown, fallback: string): string => {
  const message = (error as any)?.response?.data?.message;
  return typeof message === 'string' && message ? message : fallback;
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
}) => {
  const { toast, showToast, clearToast } = useToast();
  const initialRoleTier = normalizeTier(businessRoles.find((role) => role.id === agent.roleId)?.tier);
  const initialAgentTier = normalizeTier(agent.tier || initialRoleTier);

  const [activeTab, setActiveTab] = useState<'model' | 'tools' | 'skills' | 'basic'>('model');
  const [autoGrantPermissions, setAutoGrantPermissions] = useState(true);
  const [selectedModelId, setSelectedModelId] = useState(agent.model?.id || '');
  const [modelSearchKeyword, setModelSearchKeyword] = useState('');
  const [selectedProviderId, setSelectedProviderId] = useState((agent.model as any)?.providerId || '');
  const [selectedApiKeyId, setSelectedApiKeyId] = useState(agent.apiKeyId || '');
  const [selectedTools, setSelectedTools] = useState<string[]>(agent.tools || []);
  const [name, setName] = useState(agent.name || '');
  const [roleId, setRoleId] = useState(agent.roleId || '');
  const [tier, setTier] = useState(initialAgentTier);
  const [description, setDescription] = useState(agent.description || '');
  const [systemPrompt, setSystemPrompt] = useState(agent.systemPrompt || '');
  const [promptTemplateRef, setPromptTemplateRef] = useState<PromptTemplateRef | undefined>(agent.promptTemplateRef);
  const [capabilitiesText, setCapabilitiesText] = useState((agent.capabilities || []).join(', '));
  const [configText, setConfigText] = useState(prettyConfigText(agent.config));
  const [dailyCostLimitUsd, setDailyCostLimitUsd] = useState(extractDailyCostBudgetLimit(agent.config));
  const [testResult, setTestResult] = useState<AgentTestResult | null>(null);
  const [testedModelId, setTestedModelId] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [streamingResponse, setStreamingResponse] = useState('');
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(agent.skills || []);
  const [defaultActiveSkillIds, setDefaultActiveSkillIds] = useState<string[]>(agent.defaultActiveSkillIds || []);
  const [skillSearchKeyword, setSkillSearchKeyword] = useState('');
  const [skillCategoryFilter, setSkillCategoryFilter] = useState('');
  const [skillBindFilter, setSkillBindFilter] = useState<'all' | 'bound' | 'unbound'>('all');
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [showPromptPicker, setShowPromptPicker] = useState(false);
  const [assistantTemplatePosition, setAssistantTemplatePosition] = useState<string | undefined>(
    agent.assistantTemplatePosition,
  );
  const [showAdvancedConfig, setShowAdvancedConfig] = useState(false);

  const { data: apiKeys = [] } = useQuery<ApiKey[]>('api-keys', () => apiKeyService.getAllApiKeys());
  const { data: activeProviders = [] } = useQuery('providers-active', providerService.listActive);
  const { data: skills = [] } = useQuery<Skill[]>('skills-active', () => skillService.getSkills({ status: 'active' }));
  const selectedProvider = activeProviders.find((p) => p.id === selectedProviderId);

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

  const skillCategories = useMemo(() => {
    return Array.from(new Set(skills.map((skill) => skill.category).filter(Boolean))).sort();
  }, [skills]);

  const filteredSkills = useMemo(() => {
    const keyword = skillSearchKeyword.trim().toLowerCase();
    return skills.filter((skill) => {
      if (skillCategoryFilter && skill.category !== skillCategoryFilter) return false;
      if (skillBindFilter === 'bound' && !selectedSkillIds.includes(skill.id)) return false;
      if (skillBindFilter === 'unbound' && selectedSkillIds.includes(skill.id)) return false;

      if (keyword) {
        const haystack = [
          skill.name,
          skill.description,
          skill.slug,
          skill.category,
          ...(skill.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }

      return true;
    });
  }, [skills, skillSearchKeyword, skillCategoryFilter, skillBindFilter, selectedSkillIds]);

  const parsedCapabilities = useMemo(() => {
    return capabilitiesText
      .split(',')
      .map((cap) => cap.trim())
      .filter(Boolean);
  }, [capabilitiesText]);

  const { getRoleCodeByRoleId, syncRoleChange } = useAgentFormSync({ businessRoles, toolPermissionSets });
  const selectedRoleCode = getRoleCodeByRoleId(roleId);
  const isExclusiveAssistant = selectedRoleCode === 'human-exclusive-assistant';
  const {
    toolProviderFilter,
    setToolProviderFilter,
    toolNamespaceFilter,
    setToolNamespaceFilter,
    allowedToolIds,
    allowedTools,
    providerOptions,
    namespaceOptions,
    groupedTools,
  } = useAgentToolFilter({ availableTools, toolPermissionSets, selectedRoleCode });

  // [禁用] 基于角色的工具白名单：不再计算「不在角色白名单内」的历史工具。
  // const invalidSelectedTools = selectedTools.filter((toolId) => !allowedToolIds.has(toolId));

  const hasChanges =
    selectedModelId !== (agent.model?.id || '') ||
    selectedProviderId !== ((agent.model as any)?.providerId || '') ||
    selectedApiKeyId !== (agent.apiKeyId || '') ||
    !arraysEqual(selectedTools, agent.tools || []) ||
    name.trim() !== (agent.name || '').trim() ||
    roleId.trim() !== (agent.roleId || '').trim() ||
    tier !== initialAgentTier ||
    description.trim() !== (agent.description || '').trim() ||
    systemPrompt.trim() !== (agent.systemPrompt || '').trim() ||
    !promptTemplateRefEqual(promptTemplateRef, agent.promptTemplateRef) ||
    !arraysEqual(parsedCapabilities, agent.capabilities || []) ||
    !arraysEqual(selectedSkillIds, agent.skills || []) ||
    !arraysEqual(defaultActiveSkillIds, agent.defaultActiveSkillIds || []) ||
    dailyCostLimitUsd.trim() !== extractDailyCostBudgetLimit(agent.config) ||
    configText.trim() !== prettyConfigText(agent.config).trim();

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
    const matched = filteredApiKeys.some((key) => (key.id || key._id) === selectedApiKeyId);
    if (!matched) {
      setSelectedApiKeyId('');
    }
  }, [filteredApiKeys, selectedApiKeyId]);

  const handleEditRoleChange = (nextRoleId: string) => {
    const synced = syncRoleChange({
      nextRoleId,
      currentRoleId: roleId,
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

  const handleSetTemplate = async (position: string) => {
    const withMongoId = agent as typeof agent & { _id?: string };
    const id = withMongoId.id || withMongoId._id;
    if (!id) {
      showToast('error', 'AgentBot ID 无效，无法设置岗位模版');
      return;
    }
    try {
      await agentService.setAssistantTemplate(id, position);
      setAssistantTemplatePosition(position);
      showToast('success', '已设为岗位模版');
    } catch (error) {
      showToast('error', getErrorMessage(error, '设置岗位模版失败'));
    }
  };

  const handleClearTemplate = async () => {
    const withMongoId = agent as typeof agent & { _id?: string };
    const id = withMongoId.id || withMongoId._id;
    if (!id) {
      showToast('error', 'AgentBot ID 无效，无法取消岗位模版');
      return;
    }
    try {
      await agentService.clearAssistantTemplate(id);
      setAssistantTemplatePosition(undefined);
      showToast('success', '已取消岗位模版');
    } catch (error) {
      showToast('error', getErrorMessage(error, '取消岗位模版失败'));
    }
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
    const configParsed = parseConfigText(configText);
    if (configParsed.error) {
      showToast('error', configParsed.error);
      setActiveTab('basic');
      return;
    }
    const budgetConflict = validateDailyCostBudgetConflict(configParsed.config || {}, dailyCostLimitUsd);
    if (budgetConflict) {
      showToast('error', budgetConflict);
      setActiveTab('basic');
      return;
    }
    const nextConfig = upsertDailyCostBudget(configParsed.config || {}, dailyCostLimitUsd);

    const selectedAllowedTools = selectedTools.filter((toolId) => allowedToolIds.has(toolId));
    const basePermissions = Array.isArray(agent.permissions) ? agent.permissions : [];
    const nextPermissions = autoGrantPermissions
      ? buildAutoGrantedPermissions(selectedAllowedTools, allowedTools, basePermissions)
      : basePermissions;

    onSave({
      config: nextConfig,
      model: {
        ...selectedModel,
        ...(selectedProviderId ? { providerId: selectedProviderId } : {}),
      },
      apiKeyId: selectedApiKeyId || undefined,
      tools: selectedAllowedTools,
      permissions: nextPermissions,
      name: name.trim(),
      roleId: roleId.trim(),
      tier,
      description: description.trim(),
      systemPrompt: systemPrompt.trim(),
      promptTemplateRef,
      capabilities: parsedCapabilities,
      skills: selectedSkillIds,
      defaultActiveSkillIds: defaultActiveSkillIds.filter((id) => selectedSkillIds.includes(id)),
    });
  };

  const handleTest = async () => {
    if (!selectedModel) return;
    const withMongoId = agent as typeof agent & { _id?: string };
    const agentId = withMongoId.id || withMongoId._id;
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
      width="max-w-3xl"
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
              onClick={() => setActiveTab('model')}
              className={`py-2 text-sm font-medium border-b-2 ${
                activeTab === 'model'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              模型
            </button>
            <button
              onClick={() => setActiveTab('tools')}
              className={`py-2 text-sm font-medium border-b-2 ${
                activeTab === 'tools'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              工具管理
            </button>
            <button
              onClick={() => setActiveTab('skills')}
              className={`py-2 text-sm font-medium border-b-2 ${
                activeTab === 'skills'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              技能
            </button>
            <button
              onClick={() => setActiveTab('basic')}
              className={`py-2 text-sm font-medium border-b-2 ${
                activeTab === 'basic'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              基础信息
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
                    {model.name} ({model.provider}) - {formatModelPriceSummary(model)}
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
                    const keyId = key.id || key._id;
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

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">每日 Cost 额度 USD</label>
              <input
                type="number"
                min="0"
                step="0.000001"
                value={dailyCostLimitUsd}
                onChange={(e) => setDailyCostLimitUsd(e.target.value)}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                placeholder="例如: 2.5"
              />
              <p className="mt-1 text-xs text-muted-foreground">为空或 0 表示不启用每日 Cost 管控；保存后会写入 config.budget。</p>
            </div>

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
            <label className="inline-flex items-center text-xs text-foreground">
              <input
                type="checkbox"
                checked={autoGrantPermissions}
                onChange={(e) => setAutoGrantPermissions(e.target.checked)}
                className="h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500"
              />
              <span className="ml-2">自动赋权（默认开启）：勾选工具时自动补齐工具所需权限</span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <select
                value={toolProviderFilter}
                onChange={(e) => setToolProviderFilter(e.target.value)}
                className="border border-input rounded-md px-2 py-1.5 text-xs"
              >
                <option value="">全部 Provider</option>
                {providerOptions.map((provider) => (
                  <option key={provider} value={provider}>{provider}</option>
                ))}
              </select>
              <select
                value={toolNamespaceFilter}
                onChange={(e) => setToolNamespaceFilter(e.target.value)}
                className="border border-input rounded-md px-2 py-1.5 text-xs"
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
                    const requiredPermissionIds = getToolRequiredPermissionIds(tool);
                    return (
                      <label key={toolId} className="block border border-border rounded-md p-2 hover:bg-muted">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-medium text-foreground">{tool.name}</p>
                            {tool.description && <p className="text-xs text-muted-foreground mt-0.5">{tool.description}</p>}
                            <p className="text-xs text-muted-foreground mt-0.5">ID: {toolId}</p>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {requiredPermissionIds.length > 0 ? (
                                requiredPermissionIds.map((permissionId) => (
                                  <span key={`${toolId}-${permissionId}`} className="inline-flex items-center rounded-full bg-info/10 px-2 py-0.5 text-[10px] font-medium text-info border border-info/20">
                                    {permissionId}
                                  </span>
                                ))
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground border border-border">
                                  无需额外权限
                                </span>
                              )}
                            </div>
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
              勾选「绑定」将 skill 加入该 Agent 的绑定池（运行时可检索激活）；「默认激活」的 skill 会常驻注入全文（仅对已绑定的 skill 生效）。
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

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={skillCategoryFilter}
                onChange={(e) => setSkillCategoryFilter(e.target.value)}
                className="border border-input rounded-md px-2 py-1.5 text-xs text-foreground focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              >
                <option value="">全部类别</option>
                {skillCategories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
              <select
                value={skillBindFilter}
                onChange={(e) => setSkillBindFilter(e.target.value as 'all' | 'bound' | 'unbound')}
                className="border border-input rounded-md px-2 py-1.5 text-xs text-foreground focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              >
                <option value="all">全部（已绑定 + 未绑定）</option>
                <option value="bound">已绑定</option>
                <option value="unbound">未绑定</option>
              </select>
            </div>

            <p className="text-xs text-muted-foreground">
              共 {skills.length} 个 Skill，已绑定 {selectedSkillIds.length} 个
              {filteredSkills.length !== skills.length ? `，当前筛选 ${filteredSkills.length} 个` : ''}
            </p>

            <div className="max-h-[58vh] overflow-y-auto border border-border rounded-md p-3 space-y-2">
              {skills.length === 0 && <p className="text-xs text-muted-foreground">暂无可绑定的 active skill</p>}
              {skills.length > 0 && filteredSkills.length === 0 && (
                <p className="text-xs text-muted-foreground">没有匹配当前搜索 / 筛选条件的 Skill</p>
              )}
              {filteredSkills.map((skill) => {
                const bound = selectedSkillIds.includes(skill.id);
                const defaultActive = bound && defaultActiveSkillIds.includes(skill.id);
                return (
                  <div key={skill.id} className="border border-border rounded-md p-2 hover:bg-muted">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-foreground">{skill.name}</p>
                        {skill.description && <p className="text-xs text-muted-foreground mt-0.5">{skill.description}</p>}
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <label className="inline-flex items-center text-xs text-foreground">
                          <input
                            type="checkbox"
                            checked={bound}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...selectedSkillIds, skill.id]
                                : selectedSkillIds.filter((id) => id !== skill.id);
                              setSelectedSkillIds(next);
                              if (!e.target.checked) {
                                setDefaultActiveSkillIds((prev) => prev.filter((id) => id !== skill.id));
                              }
                            }}
                            className="h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500"
                          />
                          <span className="ml-2">绑定</span>
                        </label>
                        {bound && (
                          <label className="inline-flex items-center text-xs text-foreground">
                            <input
                              type="checkbox"
                              checked={defaultActive}
                              onChange={(e) => {
                                setDefaultActiveSkillIds((prev) => (
                                  e.target.checked
                                    ? [...prev, skill.id]
                                    : prev.filter((id) => id !== skill.id)
                                ));
                              }}
                              className="h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500"
                            />
                            <span className="ml-2">默认激活</span>
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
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

            {isExclusiveAssistant && (
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">岗位模版</label>
                {assistantTemplatePosition ? (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-2">
                    <span className="text-sm text-foreground">
                      当前岗位：
                      <span className="font-medium text-primary">
                        {POSITION_OPTIONS.find((p) => p.value === assistantTemplatePosition)?.label || assistantTemplatePosition}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={handleClearTemplate}
                      className="text-xs text-destructive hover:text-destructive"
                    >
                      取消模版
                    </button>
                  </div>
                ) : (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) handleSetTemplate(e.target.value);
                    }}
                    className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                  >
                    <option value="">选择岗位...</option>
                    {POSITION_OPTIONS.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">描述</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                rows={2}
                placeholder="简要描述这个AgentBot的职责和能力..."
              />
            </div>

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

            <div>
              <button
                type="button"
                onClick={() => setShowAdvancedConfig((v) => !v)}
                className="flex items-center gap-1 text-sm font-medium text-foreground"
              >
                <ChevronDownIcon className={`h-4 w-4 transition-transform ${showAdvancedConfig ? 'rotate-180' : ''}`} />
                高级配置（Config JSON）
              </button>
              {showAdvancedConfig && (
                <div className="mt-2">
                  <textarea
                    value={configText}
                    onChange={(e) => setConfigText(e.target.value)}
                    className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500 font-mono text-xs"
                    rows={8}
                    placeholder='例如: {"execution":{"provider":"opencode"},"budget":{"period":"day","limit":10,"unit":"runCount"}}'
                  />
                  <p className="mt-1 text-xs text-muted-foreground">编辑并保存后将更新 Agent 的 `config` 字段。</p>
                </div>
              )}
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
