import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { toolService, ToolExecutionSummary } from '../services/toolService';
import { agentService } from '../services/agentService';
import {
  NAMESPACE_OPTIONS,
  getNamespaceLabel,
  getToolKey,
  normalizeNamespace,
} from '../components/agents/tool-utils';
import {
  WrenchScrewdriverIcon,
  PlayIcon,
  CheckCircleIcon,
  XCircleIcon,
  CogIcon,
  PencilIcon,
  ClipboardDocumentIcon,
  CheckIcon,
} from '@heroicons/react/24/outline';
import type { Tool } from '../types';
import { McpTab } from '../components/mcp/McpTab';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Sheet } from '../components/ui/Sheet';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Textarea } from '../components/ui/Textarea';

const formatDateTime = (value?: Date | string) => {
  if (!value) return '暂无';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '暂无';
  return date.toLocaleString();
};

const getToolkitValue = (tool?: Partial<Tool> | null) => {
  const toolKey = getToolKey(tool);
  if (toolKey) {
    const parts = toolKey.split('.');
    if (parts.length === 4 && parts[2]) {
      return parts[2];
    }
  }
  const toolkitId = String(tool?.toolkitId || '').trim();
  if (toolkitId) {
    const segments = toolkitId.split('.');
    if (segments.length >= 3) {
      return segments[2];
    }
    if (!toolkitId.includes('.')) {
      return toolkitId;
    }
  }
  return String(tool?.resource || '').trim();
};

const getToolkitLabel = (toolkit?: string) => {
  if (toolkit === 'rd-related') return 'RD Toolkit';
  return toolkit || '—';
};

const resolveToolPrompt = (tool?: Partial<Tool> | null): string => {
  const candidates = [
    (tool as any)?.prompt,
    (tool as any)?.systemPrompt,
    (tool as any)?.config?.prompt,
    (tool as any)?.metadata?.prompt,
    (tool as any)?.implementation?.prompt,
  ];
  const matched = candidates.find((item) => typeof item === 'string' && item.trim().length > 0);
  return typeof matched === 'string' ? matched : '';
};

const resolveToolInputSchema = (tool?: Partial<Tool> | null): Record<string, any> | null => {
  const explicitSchema = (tool as any)?.inputSchema;
  if (explicitSchema && typeof explicitSchema === 'object') {
    return explicitSchema as Record<string, any>;
  }

  const legacyParameters = (tool as any)?.implementation?.parameters;
  if (!legacyParameters || typeof legacyParameters !== 'object') {
    return null;
  }

  const properties: Record<string, any> = {};
  const required: string[] = [];
  for (const [key, rawConfig] of Object.entries(legacyParameters as Record<string, any>)) {
    if (!rawConfig || typeof rawConfig !== 'object') continue;
    properties[key] = {
      type: rawConfig.type || 'string',
      description: rawConfig.description,
      enum: Array.isArray(rawConfig.enum) ? rawConfig.enum : undefined,
      default: rawConfig.default,
    };
    if (rawConfig.required) {
      required.push(key);
    }
  }

  return {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  };
};

const parseSchemaText = (value: string, label: string): Record<string, any> => {
  const raw = value.trim();
  if (!raw) {
    return { type: 'object', properties: {} };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${label} 不是合法 JSON`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} 必须是 JSON 对象`);
  }
  return parsed as Record<string, any>;
};

const stringifySchema = (value: unknown): string => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return JSON.stringify({ type: 'object', properties: {} }, null, 2);
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return JSON.stringify({ type: 'object', properties: {} }, null, 2);
  }
};

const normalizeExecutionParameters = (parameters: Record<string, any>, schema?: Record<string, any> | null) => {
  if (!schema || typeof schema !== 'object') {
    return parameters;
  }

  const properties = schema.properties;
  if (!properties || typeof properties !== 'object') {
    return parameters;
  }

  const normalized: Record<string, any> = { ...parameters };
  for (const [key, rawConfig] of Object.entries(properties as Record<string, any>)) {
    const current = normalized[key];
    if (typeof current !== 'string') continue;
    if (!rawConfig || typeof rawConfig !== 'object') continue;

    const type = Array.isArray(rawConfig.type) ? rawConfig.type[0] : rawConfig.type;
    if (type === 'object' || type === 'array') {
      const trimmed = current.trim();
      if (!trimmed) continue;
      try {
        normalized[key] = JSON.parse(trimmed);
      } catch {
        throw new Error(`参数 ${key} 需要合法 JSON`);
      }
    }
  }

  return normalized;
};

const TOOL_STATUS_OPTIONS: Array<{ value: Tool['status']; label: string }> = [
  { value: 'active', label: '活跃' },
  { value: 'hidden', label: '隐藏' },
  { value: 'deprecated', label: '已弃用' },
];

const TOOL_TYPE_OPTIONS: Array<{ value: Tool['type']; label: string }> = [
  { value: 'code_execution', label: '代码执行' },
  { value: 'web_search', label: '网络搜索' },
  { value: 'file_operation', label: '文件操作' },
  { value: 'data_analysis', label: '数据分析' },
  { value: 'video_editing', label: '视频编辑' },
  { value: 'api_call', label: 'API调用' },
  { value: 'custom', label: '自定义' },
];

const Tools: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'tools' | 'mcp'>('tools');
  const [activeTool, setActiveTool] = useState<Tool | null>(null);
  const [drawerTab, setDrawerTab] = useState<'execute' | 'edit'>('execute');
  const [providerFilter, setProviderFilter] = useState('');
  const [namespaceFilter, setNamespaceFilter] = useState('');
  const [toolkitFilter, setToolkitFilter] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [copyFeedback, setCopyFeedback] = useState<{ toolId: string; ok: boolean } | null>(null);

  const { data: tools, isLoading, refetch: refetchTools } = useQuery(['tool-registry'], () => toolService.getToolRegistry());
  const { data: summary, refetch: refetchSummary } = useQuery<ToolExecutionSummary>(
    'tool-execution-summary',
    toolService.getToolExecutionSummary,
  );
  const { data: agents } = useQuery('agents', () => agentService.getAgents());

  useEffect(() => {
    if (activeTab === 'tools') {
      void refetchTools();
      void refetchSummary();
    }
  }, [activeTab, refetchTools, refetchSummary]);

  const updateToolMutation = useMutation(
    ({ toolId, updates }: { toolId: string; updates: Partial<Tool> }) => toolService.updateTool(toolId, updates),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['tool-registry']);
        queryClient.invalidateQueries('tool-execution-summary');
        setActiveTool(null);
      },
    },
  );

  const deprecateToolMutation = useMutation((toolId: string) => toolService.deprecateTool(toolId), {
    onSuccess: () => {
      queryClient.invalidateQueries(['tool-registry']);
      queryClient.invalidateQueries('tool-execution-summary');
      setActiveTool(null);
    },
  });

  const providerOptions = useMemo(() => {
    return Array.from(new Set((tools || []).map((tool) => String(tool.provider || '').trim()).filter(Boolean))).sort();
  }, [tools]);

  const filteredTools = useMemo(() => {
    const keyword = searchKeyword.trim().toLowerCase();
    return (tools || []).filter((tool) => {
      const namespace = normalizeNamespace(tool.namespace);
      const toolkit = getToolkitValue(tool);
      const matchesProvider = !providerFilter || String(tool.provider || '').trim() === providerFilter;
      const matchesNamespace = !namespaceFilter || namespace === namespaceFilter;
      const matchesToolkit = !toolkitFilter || toolkit === toolkitFilter;
      if (!matchesProvider || !matchesNamespace || !matchesToolkit) return false;
      if (!keyword) return true;

      const searchBucket = [
        tool.name,
        tool.description,
        getToolKey(tool),
        tool.provider,
        namespace,
        getNamespaceLabel(namespace),
        toolkit,
        tool.toolkitId,
        tool.resource,
        tool.action,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return searchBucket.includes(keyword);
    });
  }, [tools, providerFilter, namespaceFilter, toolkitFilter, searchKeyword]);

  const toolkitCandidateTools = useMemo(() => {
    return (tools || []).filter((tool) => {
      const namespace = normalizeNamespace(tool.namespace);
      const matchesProvider = !providerFilter || String(tool.provider || '').trim() === providerFilter;
      const matchesNamespace = !namespaceFilter || namespace === namespaceFilter;
      return matchesProvider && matchesNamespace;
    });
  }, [tools, providerFilter, namespaceFilter]);

  const toolkitOptions = useMemo(() => {
    return Array.from(new Set(toolkitCandidateTools.map((tool) => getToolkitValue(tool)).filter(Boolean))).sort();
  }, [toolkitCandidateTools]);

  const perToolSummary = useMemo(() => {
    const map = new Map<
      string,
      { count: number; successCount: number; successRate: number; lastExecutedAt?: Date | string }
    >();
    (summary?.perTool || []).forEach((row) => {
      map.set(row.toolId, row);
    });
    return map;
  }, [summary]);

  const enabledToolsCount = useMemo(() => {
    return filteredTools.filter((tool) => tool.enabled).length;
  }, [filteredTools]);

  const handleCopyToolId = async (toolId: string) => {
    if (!toolId) return;
    try {
      await navigator.clipboard.writeText(toolId);
      setCopyFeedback({ toolId, ok: true });
    } catch {
      setCopyFeedback({ toolId, ok: false });
    }
    window.setTimeout(() => {
      setCopyFeedback((current) => (current?.toolId === toolId ? null : current));
    }, 1500);
  };

  const renderStatusBadges = (tool: Tool) => {
    const statusLabel = TOOL_STATUS_OPTIONS.find((opt) => opt.value === tool.status);
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={tool.enabled ? 'success' : 'neutral'}>{tool.enabled ? '启用' : '禁用'}</Badge>
        {tool.status && tool.status !== 'active' && (
          <Badge variant={tool.status === 'deprecated' ? 'error' : 'muted'}>{statusLabel?.label || tool.status}</Badge>
        )}
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 页面标题 */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-semibold text-foreground">工具管理</h1>
          <p className="mt-1 text-sm text-muted-foreground">管理 AI Agent 可使用的工具</p>
        </div>
      </div>

      {/* Tab 栏 */}
      <div className="inline-flex rounded-lg border border-border bg-card p-1">
        <button
          onClick={() => setActiveTab('tools')}
          className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-4 py-1.5 text-sm rounded-md transition-colors ${
            activeTab === 'tools' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          内部工具
        </button>
        <button
          onClick={() => setActiveTab('mcp')}
          className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-4 py-1.5 text-sm rounded-md transition-colors ${
            activeTab === 'mcp' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          MCP 工具
        </button>
      </div>

      {/* 工具统计 */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center">
            <WrenchScrewdriverIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <div className="ml-4 w-0 flex-1">
              <p className="text-sm text-muted-foreground truncate">总工具数</p>
              <p className="text-lg font-medium text-foreground">{tools?.length || 0}</p>
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center">
            <PlayIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <div className="ml-4 w-0 flex-1">
              <p className="text-sm text-muted-foreground truncate">总执行次数</p>
              <p className="text-lg font-medium text-foreground">{summary?.totalExecutions ?? 0}</p>
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center">
            <CheckCircleIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <div className="ml-4 w-0 flex-1">
              <p className="text-sm text-muted-foreground truncate">成功率</p>
              <p className="text-lg font-medium text-foreground">
                {summary ? `${((summary.successRate ?? 0) * 100).toFixed(1)}%` : '0.0%'}
              </p>
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center">
            <CogIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <div className="ml-4 w-0 flex-1">
              <p className="text-sm text-muted-foreground truncate">24小时调用</p>
              <p className="text-lg font-medium text-foreground">{summary?.last24hCount ?? 0}</p>
            </div>
          </div>
        </div>
      </div>

      {activeTab === 'tools' && (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          {/* 工具条 */}
          <div className="border-b border-border bg-muted px-4 py-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <Input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="搜索工具名称 / ID / 描述"
              />
              <Select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)} className="w-full">
                <option value="">全部 Provider</option>
                {providerOptions.map((provider) => (
                  <option key={provider} value={provider}>
                    {provider}
                  </option>
                ))}
              </Select>
              <Select value={namespaceFilter} onChange={(e) => setNamespaceFilter(e.target.value)} className="w-full">
                <option value="">全部 Namespace</option>
                {NAMESPACE_OPTIONS.map((namespace) => (
                  <option key={namespace.value} value={namespace.value}>
                    {namespace.label}
                  </option>
                ))}
              </Select>
              <Select value={toolkitFilter} onChange={(e) => setToolkitFilter(e.target.value)} className="w-full">
                <option value="">全部 Toolkit</option>
                {toolkitOptions.map((toolkit) => (
                  <option key={toolkit} value={toolkit}>
                    {getToolkitLabel(toolkit)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>启用工具: {enabledToolsCount}</span>
              <span>Provider: {providerOptions.length}</span>
              <span>Namespace: {NAMESPACE_OPTIONS.length}</span>
              <span>结果数: {filteredTools.length}</span>
            </div>
          </div>

          {/* 列表（表格） */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">工具</th>
                  <th className="px-4 py-3 font-medium">分类</th>
                  <th className="px-4 py-3 font-medium">状态</th>
                  <th className="px-4 py-3 font-medium">调用统计</th>
                  <th className="px-4 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredTools.map((tool) => {
                  const toolKey = getToolKey(tool);
                  const rowSummary = perToolSummary.get(toolKey);
                  const toolkitValue = getToolkitValue(tool);
                  const successRate =
                    rowSummary && rowSummary.count > 0
                      ? `${Math.round((rowSummary.successCount / rowSummary.count) * 100)}%`
                      : '暂无';
                  return (
                    <tr key={toolKey || tool.id} className="border-b align-top last:border-0">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <button
                            className="text-left font-medium text-foreground hover:underline"
                            onClick={() => {
                              setActiveTool(tool);
                              setDrawerTab('edit');
                            }}
                          >
                            {tool.name}
                          </button>
                        </div>
                        {tool.description && (
                          <p className="mt-0.5 max-w-[24rem] truncate text-xs text-muted-foreground" title={tool.description}>
                            {tool.description}
                          </p>
                        )}
                        <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                          <span className="font-mono">{toolKey || '—'}</span>
                          {toolKey && (
                            <button
                              type="button"
                              onClick={() => handleCopyToolId(toolKey)}
                              className="inline-flex items-center text-muted-foreground hover:text-foreground"
                              title="复制工具 ID"
                            >
                              {copyFeedback?.toolId === toolKey && copyFeedback.ok ? (
                                <CheckIcon className="h-3.5 w-3.5 text-success" />
                              ) : (
                                <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                          {copyFeedback?.toolId === toolKey && !copyFeedback.ok && (
                            <span className="text-destructive">复制失败</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        <div>Provider: {tool.provider || '—'}</div>
                        <div>Namespace: {getNamespaceLabel(tool.namespace)}</div>
                        <div>Toolkit: {getToolkitLabel(toolkitValue)}</div>
                      </td>
                      <td className="px-4 py-3">{renderStatusBadges(tool)}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        <div>调用次数: {rowSummary?.count || 0}</div>
                        <div>成功率: {successRate}</div>
                        <div>最后调用: {formatDateTime(rowSummary?.lastExecutedAt)}</div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setActiveTool(tool);
                              setDrawerTab('edit');
                            }}
                          >
                            <PencilIcon className="h-3.5 w-3.5" />
                            编辑
                          </Button>
                          {tool.status !== 'deprecated' && (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => {
                                setActiveTool(tool);
                                setDrawerTab('edit');
                              }}
                            >
                              弃用
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredTools.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center">
                      <WrenchScrewdriverIcon className="mx-auto h-12 w-12 text-muted-foreground" />
                      <p className="mt-2 text-sm font-medium text-foreground">未找到匹配工具</p>
                      <p className="mt-1 text-sm text-muted-foreground">请尝试调整筛选或搜索关键词</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'mcp' && <McpTab />}

      {activeTool && (
        <ToolActionDrawer
          tool={activeTool}
          agents={agents || []}
          tab={drawerTab}
          onTabChange={setDrawerTab}
          onClose={() => setActiveTool(null)}
          onSave={(updates) => {
            const toolId = getToolKey(activeTool);
            if (!toolId) {
              return;
            }
            updateToolMutation.mutate({ toolId, updates });
          }}
          onDeprecate={() => {
            const toolId = getToolKey(activeTool);
            if (!toolId) {
              return;
            }
            deprecateToolMutation.mutate(toolId);
          }}
          isSaving={updateToolMutation.isLoading}
          isDeprecating={deprecateToolMutation.isLoading}
          saveError={updateToolMutation.error instanceof Error ? updateToolMutation.error.message : undefined}
          deprecateError={deprecateToolMutation.error instanceof Error ? deprecateToolMutation.error.message : undefined}
        />
      )}
    </div>
  );
};

const ToolActionDrawer: React.FC<{
  tool: Tool;
  agents: any[];
  tab: 'execute' | 'edit';
  onTabChange: (tab: 'execute' | 'edit') => void;
  onClose: () => void;
  onSave: (updates: Partial<Tool>) => void;
  onDeprecate: () => void;
  isSaving: boolean;
  isDeprecating: boolean;
  saveError?: string;
  deprecateError?: string;
}> = ({ tool, agents, tab, onTabChange, onClose, onSave, onDeprecate, isSaving, isDeprecating, saveError, deprecateError }) => {
  const toolKey = getToolKey(tool);
  const { data: toolDetail, isFetching: isLoadingToolDetail } = useQuery(
    ['tool-detail', toolKey],
    () => toolService.getTool(toolKey),
    {
      enabled: Boolean(toolKey),
      staleTime: 0,
    },
  );

  const effectiveTool = toolDetail || tool;
  const inputSchema = resolveToolInputSchema(effectiveTool);

  const [parameters, setParameters] = useState<any>({});
  const [agentId, setAgentId] = useState('');
  const [isExecuting, setIsExecuting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [executeError, setExecuteError] = useState('');
  const [confirmDeprecate, setConfirmDeprecate] = useState(false);

  const [name, setName] = useState(effectiveTool.name || '');
  const [description, setDescription] = useState(effectiveTool.description || '');
  const [category, setCategory] = useState(effectiveTool.category || '');
  const [type, setType] = useState(effectiveTool.type || 'custom');
  const [enabled, setEnabled] = useState(effectiveTool.enabled !== false);
  const [status, setStatus] = useState<Tool['status']>(effectiveTool.status || 'active');
  const [prompt, setPrompt] = useState(resolveToolPrompt(effectiveTool));
  const [inputSchemaText, setInputSchemaText] = useState(stringifySchema(inputSchema));
  const [outputSchemaText, setOutputSchemaText] = useState(stringifySchema((effectiveTool as any)?.outputSchema));
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setParameters({});
    setAgentId('');
    setIsExecuting(false);
    setResult(null);
    setExecuteError('');

    setName(effectiveTool.name || '');
    setDescription(effectiveTool.description || '');
    setCategory(effectiveTool.category || '');
    setType(effectiveTool.type || 'custom');
    setEnabled(effectiveTool.enabled !== false);
    setStatus(effectiveTool.status || 'active');
    setPrompt(resolveToolPrompt(effectiveTool));
    setInputSchemaText(stringifySchema(resolveToolInputSchema(effectiveTool)));
    setOutputSchemaText(stringifySchema((effectiveTool as any)?.outputSchema));
    setFormError('');
    setConfirmDeprecate(false);
  }, [effectiveTool]);

  const handleExecute = async () => {
    setIsExecuting(true);
    setResult(null);
    setExecuteError('');
    try {
      const executionParameters = normalizeExecutionParameters(parameters, inputSchema);
      const executionResult = await toolService.executeTool(getToolKey(effectiveTool), agentId, executionParameters);
      setResult({
        ...executionResult,
        success: executionResult.status === 'completed',
      });
    } catch (error) {
      setResult({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
      setExecuteError(error instanceof Error ? error.message : '执行失败，请稍后重试');
    } finally {
      setIsExecuting(false);
    }
  };

  const handleSave = () => {
    let nextInputSchema: Record<string, any>;
    let nextOutputSchema: Record<string, any>;
    try {
      nextInputSchema = parseSchemaText(inputSchemaText, '输入参数 Schema');
      nextOutputSchema = parseSchemaText(outputSchemaText, '输出参数 Schema');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Schema 格式错误');
      return;
    }

    if (!name.trim() || !description.trim()) {
      setFormError('名称与描述为必填项');
      return;
    }

    setFormError('');
    const updates: Partial<Tool> & Record<string, any> = {
      name: name.trim(),
      description: description.trim(),
      category: category.trim(),
      type,
      enabled,
      status,
      prompt: prompt.trim() || undefined,
      inputSchema: nextInputSchema,
      outputSchema: nextOutputSchema,
    };
    onSave(updates);
  };

  const renderParameterInputs = () => {
    if (!inputSchema?.properties || typeof inputSchema.properties !== 'object') {
      return (
        <div className="rounded-md border border-dashed border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
          当前工具未声明参数 Schema，可直接执行空参数。
        </div>
      );
    }

    const required = new Set(Array.isArray(inputSchema.required) ? inputSchema.required.map((item: unknown) => String(item)) : []);
    return Object.entries(inputSchema.properties as Record<string, any>).map(([key, config]) => (
      <div key={key} className="mb-4">
        <label className="mb-1 block text-sm font-medium text-foreground">
          {key} {required.has(key) && <span className="text-destructive">*</span>}
        </label>
        {Array.isArray(config.enum) && config.enum.length > 0 ? (
          <Select
            value={parameters[key] ?? ''}
            onChange={(e) => setParameters({ ...parameters, [key]: e.target.value })}
            className="w-full"
          >
            <option value="">请选择</option>
            {config.enum.map((item: unknown) => {
              const value = String(item);
              return (
                <option key={value} value={value}>
                  {value}
                </option>
              );
            })}
          </Select>
        ) : config.type === 'boolean' ? (
          <label className="inline-flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={Boolean(parameters[key])}
              onChange={(e) => setParameters({ ...parameters, [key]: e.target.checked })}
              className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
            />
            {config.description || '布尔值'}
          </label>
        ) : config.type === 'string' ? (
          <Input
            type="text"
            value={parameters[key] || ''}
            onChange={(e) => setParameters({ ...parameters, [key]: e.target.value })}
            placeholder={config.description || `Enter ${key}`}
          />
        ) : config.type === 'number' || config.type === 'integer' ? (
          <Input
            type="number"
            value={parameters[key] || ''}
            onChange={(e) => setParameters({ ...parameters, [key]: Number(e.target.value) })}
            placeholder={config.description || `Enter ${key}`}
          />
        ) : config.type === 'object' || config.type === 'array' ? (
          <Textarea
            value={parameters[key] || ''}
            onChange={(e) => setParameters({ ...parameters, [key]: e.target.value })}
            className="font-mono text-xs"
            rows={4}
            placeholder={config.description || `请输入 ${key} 的 JSON`}
          />
        ) : (
          <Textarea
            value={parameters[key] || ''}
            onChange={(e) => setParameters({ ...parameters, [key]: e.target.value })}
            rows={3}
            placeholder={config.description || `Enter ${key}`}
          />
        )}
      </div>
    ));
  };

  return (
    <>
      <Sheet open onClose={onClose} title={effectiveTool.name} width="max-w-2xl">
        <div className="inline-flex rounded-lg border border-border bg-muted p-1">
          <button
            onClick={() => onTabChange('execute')}
            className={`px-4 py-1.5 text-sm rounded ${tab === 'execute' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-card'}`}
          >
            执行
          </button>
          <button
            onClick={() => onTabChange('edit')}
            className={`px-4 py-1.5 text-sm rounded ${tab === 'edit' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-card'}`}
          >
            修改
          </button>
        </div>

        <div className="mt-4">
          {tab === 'execute' ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">{effectiveTool.description}</p>
              {isLoadingToolDetail && <p className="text-xs text-muted-foreground">正在同步工具详情...</p>}
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">选择执行 Agent</label>
                <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} className="w-full">
                  <option value="">选择 Agent...</option>
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name}
                    </option>
                  ))}
                </Select>
              </div>
              {renderParameterInputs()}
              {result && (
                <div
                  className={`rounded-md border px-3 py-2 text-sm ${
                    (result.success ?? result.status === 'completed')
                      ? 'border-success/30 bg-success/10 text-foreground'
                      : 'border-destructive/30 bg-destructive/10 text-foreground'
                  }`}
                >
                  <p className={`font-medium ${(result.success ?? result.status === 'completed') ? 'text-success' : 'text-destructive'}`}>
                    {(result.success ?? result.status === 'completed') ? '执行成功' : '执行失败'}
                  </p>
                  <pre className="mt-2 whitespace-pre-wrap break-all text-xs">
                    {JSON.stringify(result, null, 2)}
                  </pre>
                </div>
              )}
              {executeError && <div className="text-sm text-destructive">{executeError}</div>}
              <div className="flex justify-end">
                <Button onClick={handleExecute} disabled={!agentId || isExecuting} loading={isExecuting}>
                  {isExecuting ? '执行中…' : '开始执行'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-muted-foreground">
                <div className="rounded-md bg-muted px-3 py-2">Provider: {effectiveTool.provider || '—'}</div>
                <div className="rounded-md bg-muted px-3 py-2">Namespace: {getNamespaceLabel(effectiveTool.namespace)}</div>
                <div className="rounded-md bg-muted px-3 py-2">Toolkit: {getToolkitLabel(getToolkitValue(effectiveTool))}</div>
                <div className="rounded-md bg-muted px-3 py-2">Action: {effectiveTool.action || '—'}</div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">名称</label>
                <Input type="text" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">描述</label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-foreground">分类</label>
                  <Input type="text" value={category} onChange={(e) => setCategory(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-foreground">类型</label>
                  <Select value={type} onChange={(e) => setType(e.target.value as Tool['type'])} className="w-full">
                    {TOOL_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-foreground">状态</label>
                  <Select value={status} onChange={(e) => setStatus(e.target.value as Tool['status'])} className="w-full">
                    {TOOL_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex items-center pt-6">
                  <input
                    id="edit-tool-enabled"
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
                  />
                  <label htmlFor="edit-tool-enabled" className="ml-2 text-sm text-foreground">
                    启用工具
                  </label>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">Prompt（可选）</label>
                <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">输入参数 Schema（JSON）</label>
                <Textarea
                  value={inputSchemaText}
                  onChange={(e) => setInputSchemaText(e.target.value)}
                  className="font-mono text-xs"
                  rows={8}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">输出参数 Schema（JSON，可选）</label>
                <Textarea
                  value={outputSchemaText}
                  onChange={(e) => setOutputSchemaText(e.target.value)}
                  className="font-mono text-xs"
                  rows={6}
                />
              </div>

              {effectiveTool.status !== 'deprecated' && (
                <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4">
                  <h4 className="text-sm font-semibold text-destructive">危险操作</h4>
                  <p className="mt-1 text-xs text-muted-foreground">弃用后将自动设置为 `status=deprecated` 且 `enabled=false`。</p>
                  <Button
                    variant="danger"
                    className="mt-3"
                    onClick={() => setConfirmDeprecate(true)}
                    disabled={isSaving || isDeprecating}
                    loading={isDeprecating}
                  >
                    <XCircleIcon className="h-4 w-4" />
                    弃用工具
                  </Button>
                  {deprecateError && <div className="mt-2 text-xs text-destructive">{deprecateError}</div>}
                </div>
              )}

              {formError && <div className="text-sm text-destructive">{formError}</div>}
              {saveError && <div className="text-sm text-destructive">保存失败: {saveError}</div>}

              <div className="flex justify-end">
                <Button onClick={handleSave} disabled={isSaving || isDeprecating} loading={isSaving}>
                  保存
                </Button>
              </div>
            </div>
          )}
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmDeprecate}
        onClose={() => setConfirmDeprecate(false)}
        onConfirm={() => {
          setConfirmDeprecate(false);
          onDeprecate();
        }}
        title="弃用工具"
        description={`确认弃用工具「${effectiveTool.name}」吗？弃用后该工具将被标记为 deprecated 且禁用。`}
        confirmText="弃用"
        variant="danger"
        loading={isDeprecating}
      />
    </>
  );
};

export default Tools;
