import React, { useEffect, useMemo, useState } from 'react';
import { CpuChipIcon, LockClosedIcon, GlobeAltIcon } from '@heroicons/react/24/outline';
import { useQuery } from 'react-query';
import { PromptTemplateRefPicker } from '../PromptTemplateRefPicker';
import type { PromptTemplateRefValue } from '../PromptTemplateRefPicker';
import { useToast } from '../../hooks/useToast';
import Toast from '../Toast';
import { apiKeyService } from '../../services/apiKeyService';
import type { ApiKey } from '../../services/apiKeyService';
import { providerService } from '../../services/providerService';
import projectService from '../../services/projectService';
import type { AgentTier } from '../../services/agentService';
import { useAgentFormSync } from './hooks/useAgentFormSync';
import { useAgentToolFilter } from './hooks/useAgentToolFilter';
import { ImportAgentPanel } from './ImportAgentPanel';
import type { CreateAgentModalProps } from './types';
import type { AIModel, Project } from '../../types';
import {
  buildAutoGrantedPermissions,
  filterAndSortModelsByApiKeys,
  formatModelPriceSummary,
  getRoleDisplayName,
  getTierLabel,
  getToolKey,
  getToolNamespaceDisplay,
  getToolRequiredPermissionIds,
  isProviderCompatible,
  normalizeTier,
} from './utils';

type CreateStep = 'basic' | 'model' | 'tools';

const STEP_LABELS: Record<CreateStep, string> = {
  basic: '基础信息',
  model: '模型设置',
  tools: '工具设置',
};

const STEP_ORDER: CreateStep[] = ['basic', 'model', 'tools'];

export const CreateAgentModal: React.FC<CreateAgentModalProps> = ({
  availableModels,
  availableTools,
  toolPermissionSets,
  businessRoles,
  isLoading,
  onClose,
  onCreate,
}) => {
  const { toast, showToast, clearToast } = useToast();
  const [mode, setMode] = useState<'manual' | 'import'>('manual');
  const [step, setStep] = useState<CreateStep>('basic');
  const [autoGrantPermissions, setAutoGrantPermissions] = useState(true);
  const [importFromTemplate, setImportFromTemplate] = useState(false);
  const [modelSearchKeyword, setModelSearchKeyword] = useState('');
  const [formData, setFormData] = useState<{
    name: string;
    roleId: string;
    tier: AgentTier;
    systemPrompt: string;
    promptTemplateRef: PromptTemplateRefValue | undefined;
    capabilities: string;
    modelId: string;
    providerId: string;
    apiKeyId: string;
    selectedTools: string[];
    projectId: string;
  }>({
    name: '',
    roleId: '',
    tier: 'executor' as AgentTier,
    systemPrompt: '',
    promptTemplateRef: undefined,
    capabilities: '',
    modelId: availableModels[0]?.id || '',
    providerId: '',
    apiKeyId: '',
    selectedTools: [] as string[],
    projectId: '',
  });

  const { data: apiKeys = [] } = useQuery<ApiKey[]>('api-keys', () => apiKeyService.getAllApiKeys());
  const { data: activeProviders = [] } = useQuery('providers-active', providerService.listActive);
  const { data: projects = [] } = useQuery<Project[]>('projects', projectService.getProjects);
  const selectedProvider = activeProviders.find((p) => p.id === formData.providerId);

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
    if (formData.providerId) {
      const channelModels = activeProviders.find((p) => p.id === formData.providerId)?.supportedModels || [];
      return availableModels.filter((m) => channelModels.includes(m.id));
    }
    return filterAndSortModelsByApiKeys(availableModels, apiKeys);
  }, [availableModels, apiKeys, activeProviders, formData.providerId]);
  const selectedModel = selectableModels.find((m) => m.id === formData.modelId);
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

  const { getRoleCodeByRoleId, syncRoleChange } = useAgentFormSync({ businessRoles, toolPermissionSets });
  const selectedRoleCode = getRoleCodeByRoleId(formData.roleId);
  const { allowedToolIds, allowedTools, toolNamespaceFilter, setToolNamespaceFilter, namespaceOptions, groupedTools } =
    useAgentToolFilter({ availableTools, toolPermissionSets, selectedRoleCode });

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      selectedTools: prev.selectedTools.filter((toolId) => allowedToolIds.has(toolId)),
    }));
  }, [allowedToolIds]);

  useEffect(() => {
    setFormData((prev) => {
      if (selectableModels.length === 0) {
        if (!prev.modelId && !prev.apiKeyId) return prev;
        return {
          ...prev,
          modelId: '',
          apiKeyId: '',
        };
      }

      const currentModelStillSelectable = selectableModels.some((model) => model.id === prev.modelId);
      if (currentModelStillSelectable) return prev;

      return {
        ...prev,
        modelId: selectableModels[0].id,
        apiKeyId: '',
      };
    });
  }, [selectableModels]);

  const handleCreateRoleChange = (nextRoleId: string) => {
    const nextRole = businessRoles.find((role) => role.id === nextRoleId);
    setFormData((prev) => {
      const synced = syncRoleChange({
        nextRoleId,
        currentRoleId: prev.roleId,
        agentName: prev.name,
        currentSystemPrompt: prev.systemPrompt,
        currentSelectedTools: prev.selectedTools,
        emptyPromptFallback: 'keep-current',
      });

      return {
        ...prev,
        roleId: nextRoleId,
        tier: synced.tier,
        systemPrompt: synced.systemPrompt,
        selectedTools: synced.selectedTools,
        // 选择角色后自动回填角色能力集（REQ-0201）
        capabilities: (nextRole?.capabilities || []).join(', '),
      };
    });
  };

  const handleNext = () => {
    if (step === 'basic') {
      if (!formData.name.trim()) {
        showToast('error', '请输入名称');
        return;
      }
      if (!formData.roleId) {
        showToast('error', '请选择角色');
        return;
      }
      setStep('model');
    } else if (step === 'model') {
      if (!selectedModel) {
        showToast('error', '请选择一个模型');
        return;
      }
      setStep('tools');
    }
  };

  const handleBack = () => {
    const index = STEP_ORDER.indexOf(step);
    if (index > 0) {
      setStep(STEP_ORDER[index - 1]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModel) {
      showToast('error', '请选择一个模型');
      setStep('model');
      return;
    }

    const basePermissions: string[] = [];
    const nextPermissions = autoGrantPermissions
      ? buildAutoGrantedPermissions(formData.selectedTools, allowedTools, basePermissions)
      : basePermissions;

    onCreate({
      name: formData.name,
      roleId: formData.roleId,
      tier: formData.tier,
      systemPrompt: formData.systemPrompt,
      capabilities: formData.capabilities.split(',').map((cap) => cap.trim()).filter(Boolean),
      model: {
        ...selectedModel,
        ...(formData.providerId ? { providerId: formData.providerId } : {}),
      },
      apiKeyId: formData.apiKeyId || undefined,
      projectId: formData.projectId || undefined,
      isActive: true,
      tools: formData.selectedTools,
      permissions: nextPermissions,
      personality: {
        workEthic: 80,
        creativity: 75,
        leadership: 70,
        teamwork: 80,
      },
      learningAbility: 80,
    } as any);
  };

  return (
    <div className="fixed inset-0 bg-black/30 overflow-y-auto h-full w-full z-50">
      <div className="relative top-10 mx-auto p-6 border w-[600px] shadow-lg rounded-lg bg-card max-h-[90vh] overflow-y-auto">
        <h3 className="text-xl font-semibold text-foreground mb-6">创建新Agent</h3>

        {/* 创建模式切换：手动编辑（默认）/ 导入 JSON */}
        <div className="mb-5 border-b border-border">
          <nav className="-mb-px flex space-x-6">
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`py-2 text-sm font-medium border-b-2 ${
                mode === 'manual'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              手动编辑
            </button>
            <button
              type="button"
              onClick={() => setMode('import')}
              className={`py-2 text-sm font-medium border-b-2 ${
                mode === 'import'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              导入
            </button>
          </nav>
        </div>

        {mode === 'manual' && (
          <>
            {/* 三步步骤指示 */}
            <div className="mb-6 flex items-center gap-2">
          {STEP_ORDER.map((stepKey, index) => {
            const active = step === stepKey;
            const done = STEP_ORDER.indexOf(step) > index;
            return (
              <React.Fragment key={stepKey}>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                      active
                        ? 'bg-primary text-primary-foreground'
                        : done
                          ? 'bg-primary/20 text-primary'
                          : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className={`text-sm ${active ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
                    {STEP_LABELS[stepKey]}
                  </span>
                </div>
                {index < STEP_ORDER.length - 1 && <div className="h-px flex-1 bg-border" />}
              </React.Fragment>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {step === 'basic' && (
            <>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">名称 <span className="text-destructive">*</span></label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                  placeholder="例如: 智能助手"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1">所属项目</label>
                <select
                  value={formData.projectId}
                  onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
                  className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value="">全局（无项目）</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1">角色 <span className="text-destructive">*</span></label>
                <select
                  value={formData.roleId}
                  onChange={(e) => handleCreateRoleChange(e.target.value)}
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
                  value={formData.tier}
                  onChange={(e) => setFormData((prev) => ({ ...prev, tier: normalizeTier(e.target.value) }))}
                  className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value="core_kernel">高管层</option>
                  <option value="manager">经理层</option>
                  <option value="executor">执行层</option>
                  <option value="intern">实习生</option>
                </select>
                <p className="mt-1 text-xs text-muted-foreground">建议与角色默认层级保持一致；不一致会被后端校验拒绝。</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1">能力集 (逗号分隔)</label>
                <input
                  type="text"
                  value={formData.capabilities}
                  onChange={(e) => setFormData({ ...formData, capabilities: e.target.value })}
                  className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                  placeholder="例如: 文本生成, 代码编写, 数据分析"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1">系统提示 (System Prompt)</label>
                <textarea
                  value={formData.systemPrompt}
                  onChange={(e) => setFormData({ ...formData, systemPrompt: e.target.value })}
                  className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500 font-mono text-sm"
                  rows={4}
                  placeholder="定义Agent的行为和角色，例如: 你是一位专业的软件工程师..."
                />
                <label className="mt-2 inline-flex items-center text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={importFromTemplate}
                    onChange={(e) => {
                      setImportFromTemplate(e.target.checked);
                      if (!e.target.checked) {
                        setFormData((prev) => ({ ...prev, promptTemplateRef: undefined }));
                      }
                    }}
                    className="h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500"
                  />
                  <span className="ml-2">从模版库导入</span>
                </label>
                {importFromTemplate && (
                  <div className="mt-2">
                    <PromptTemplateRefPicker
                      value={formData.promptTemplateRef}
                      onChange={(next) => setFormData({ ...formData, promptTemplateRef: next })}
                      onApplyTemplate={({ content }) => {
                        setFormData((prev) => ({
                          ...prev,
                          systemPrompt: content,
                        }));
                      }}
                      helperText="仅用于填充 Prompt 文本，不会在 Agent 上保存模板绑定关系。"
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {step === 'model' && (
            <>
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  <GlobeAltIcon className="h-4 w-4 inline mr-1" />
                  渠道 <span className="text-destructive">*</span>
                </label>
                <select
                  value={formData.providerId}
                  onChange={(e) => setFormData({ ...formData, providerId: e.target.value, modelId: '', apiKeyId: '' })}
                  className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value="">自动匹配（基于 API Key）</option>
                  {activeProviders.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}（{provider.supportedModels.length} 个模型）
                    </option>
                  ))}
                </select>
                {activeProviders.length === 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    暂无可用渠道，请先在「渠道管理」中开通渠道，或使用 API Key 自动匹配模式。
                  </p>
                )}
                {selectedProvider && (
                  <p className="mt-1 text-xs text-info">
                    已选择渠道：{selectedProvider.name}，仅显示该渠道支持的模型
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-2">
                  <CpuChipIcon className="h-4 w-4 inline mr-1" />
                  模型设置 <span className="text-destructive">*</span>
                </label>
                <input
                  type="text"
                  value={modelSearchKeyword}
                  onChange={(e) => setModelSearchKeyword(e.target.value)}
                  placeholder="搜索模型名称 / ID（模型库较大，请输入关键词）"
                  className="mb-2 block w-full border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                />
                <select
                  value={formData.modelId}
                  onChange={(e) => setFormData({ ...formData, modelId: e.target.value, apiKeyId: '' })}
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
                {selectedModel && (
                  <div className="mt-2 rounded-md bg-muted p-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Max Tokens:</span>
                      <span className="font-medium">{selectedModel.maxTokens.toLocaleString()}</span>
                    </div>
                    <div className="mt-1 flex justify-between">
                      <span className="text-muted-foreground">Temperature:</span>
                      <span className="font-medium">{selectedModel.temperature}</span>
                    </div>
                  </div>
                )}
              </div>

              {selectedModel && (
                <div>
                  <label className="mb-2 block text-sm font-medium text-foreground">
                    <LockClosedIcon className="mr-1 inline h-4 w-4" />
                    选择API密钥
                    <span className="ml-1 text-xs text-muted-foreground">(可选，使用环境变量作为默认)</span>
                  </label>
                  <select
                    value={formData.apiKeyId}
                    onChange={(e) => setFormData({ ...formData, apiKeyId: e.target.value })}
                    className="block w-full border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                  >
                    <option value="">{formData.providerId ? '使用渠道 Key（默认）' : '使用系统默认密钥'}</option>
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
                      {formData.providerId
                        ? '未找到匹配的自定义 API 密钥，将使用渠道 Key'
                        : `未找到 ${selectedModel.provider} 的活跃API密钥，将使用系统默认配置`}
                    </p>
                  )}
                  {filteredApiKeys.length > 0 && !formData.apiKeyId && (
                    <p className="mt-2 text-sm text-info">
                      已配置 {filteredApiKeys.length} 个 {selectedModel.provider} API密钥可供选择
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {step === 'tools' && (
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">工具设置</label>
              <label className="mb-2 inline-flex items-center text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={autoGrantPermissions}
                  onChange={(e) => setAutoGrantPermissions(e.target.checked)}
                  className="h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500"
                />
                <span className="ml-2">自动赋权（默认开启）：勾选工具时自动补齐工具所需权限</span>
              </label>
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
              <div className="max-h-64 overflow-y-auto border border-border rounded-md p-3 space-y-2">
                {groupedTools.map((group) => (
                  <div key={group.namespace} className="space-y-1">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{getToolNamespaceDisplay(group.namespace)}</p>
                    {group.items.map((tool) => {
                      const toolId = getToolKey(tool);
                      const checked = formData.selectedTools.includes(toolId);
                      const requiredPermissionIds = getToolRequiredPermissionIds(tool);
                      return (
                        <label key={toolId} className="block border border-border rounded-md p-2 hover:bg-muted">
                          <div className="flex items-start justify-between gap-3 text-sm text-foreground">
                            <div>
                              <p className="font-medium text-foreground">{tool.name}</p>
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
                                setFormData((prev) => ({
                                  ...prev,
                                  selectedTools: e.target.checked
                                    ? [...prev.selectedTools, toolId]
                                    : prev.selectedTools.filter((id) => id !== toolId),
                                }));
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
                  <p className="text-xs text-muted-foreground">暂无可用工具</p>
                )}
              </div>
              {/* [禁用] 白名单模式：仅可选择当前角色工具权限集中的工具子集。 */}
              <p className="mt-1 text-xs text-muted-foreground">工具直接分配给 Bot，不再经过角色授权。</p>
            </div>
          )}

          <div className="flex justify-between pt-4 border-t">
            <div>
              {step === 'basic' ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-input rounded-md text-foreground hover:bg-muted"
                >
                  取消
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-4 py-2 border border-input rounded-md text-foreground hover:bg-muted"
                >
                  上一步
                </button>
              )}
            </div>
            <div className="flex gap-3">
              {step !== 'tools' ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="px-4 py-2 bg-primary-600 text-primary-foreground rounded-md hover:bg-primary-700"
                >
                  下一步
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isLoading || !formData.modelId || !formData.roleId}
                  className="px-4 py-2 bg-primary-600 text-primary-foreground rounded-md hover:bg-primary-700 disabled:opacity-50"
                >
                  {isLoading ? '创建中...' : '创建AgentBot'}
                </button>
              )}
            </div>
          </div>
        </form>
          </>
        )}

        {mode === 'import' && (
          <ImportAgentPanel
            businessRoles={businessRoles}
            isLoading={isLoading}
            onCreate={onCreate}
            onCancel={onClose}
          />
        )}
      </div>

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};
