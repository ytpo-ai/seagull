import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { toolService, ToolExecutionSummary } from '../services/toolService';
import { agentService } from '../services/agentService';
import { queryKeys, invalidate } from '../lib/queryKeys';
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
  CogIcon,
  ClipboardDocumentIcon,
  CheckIcon,
} from '@heroicons/react/24/outline';
import type { Tool } from '../types';
import { McpTab } from '../components/mcp/McpTab';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Sheet } from '../components/ui/Sheet';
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

const stringifyJson = (value: unknown): string => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return '{}';
    }
  }
  return '{}';
};

const TOOL_STATUS_OPTIONS: Array<{ value: Tool['status']; label: string }> = [
  { value: 'active', label: '活跃' },
  { value: 'hidden', label: '隐藏' },
  { value: 'deprecated', label: '已弃用' },
];

const Tools: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'tools' | 'mcp'>('tools');
  const [activeTool, setActiveTool] = useState<Tool | null>(null);
  const [drawerTab, setDrawerTab] = useState<'debug' | 'settings'>('debug');
  const [providerFilter, setProviderFilter] = useState('');
  const [namespaceFilter, setNamespaceFilter] = useState('');
  const [toolkitFilter, setToolkitFilter] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [copyFeedback, setCopyFeedback] = useState<{ toolId: string; ok: boolean } | null>(null);

  const { data: tools, isLoading, refetch: refetchTools } = useQuery(queryKeys.tools.registry, () => toolService.getToolRegistry());
  const { data: summary, refetch: refetchSummary } = useQuery<ToolExecutionSummary>(
    queryKeys.tools.execSummary,
    toolService.getToolExecutionSummary,
  );
  const { data: agents } = useQuery(queryKeys.agents.all, () => agentService.getAgents());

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
        void invalidate.tools(queryClient);
        setActiveTool(null);
      },
    },
  );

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
        {tool.builtinForAllBots && <Badge variant="info">全员内置</Badge>}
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
                              setDrawerTab('debug');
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
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setActiveTool(tool);
                            setDrawerTab('debug');
                          }}
                        >
                          <CogIcon className="h-3.5 w-3.5" />
                          配置
                        </Button>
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
          isSaving={updateToolMutation.isLoading}
          saveError={updateToolMutation.error instanceof Error ? updateToolMutation.error.message : undefined}
        />
      )}
    </div>
  );
};

const ToolActionDrawer: React.FC<{
  tool: Tool;
  agents: any[];
  tab: 'debug' | 'settings';
  onTabChange: (tab: 'debug' | 'settings') => void;
  onClose: () => void;
  onSave: (updates: Partial<Tool>) => void;
  isSaving: boolean;
  saveError?: string;
}> = ({ tool, agents, tab, onTabChange, onClose, onSave, isSaving, saveError }) => {
  const toolKey = getToolKey(tool);
  const { data: toolDetail } = useQuery(
    queryKeys.tools.detail(toolKey),
    () => toolService.getTool(toolKey),
    {
      enabled: Boolean(toolKey),
      staleTime: 0,
    },
  );

  const effectiveTool = toolDetail || tool;

  // 设置态：开启/停止 + prompt
  const [enabled, setEnabled] = useState(effectiveTool.enabled !== false);
  const [builtinForAllBots, setBuiltinForAllBots] = useState(effectiveTool.builtinForAllBots === true);
  const [prompt, setPrompt] = useState(resolveToolPrompt(effectiveTool));
  const [formError, setFormError] = useState('');

  // 调试态：执行 bot + 默认调试输入 + 流式结果
  const [agentId, setAgentId] = useState('');
  const [debugInputText, setDebugInputText] = useState(stringifyJson(effectiveTool.debugInput));
  const [isDebugging, setIsDebugging] = useState(false);
  const [debugStatus, setDebugStatus] = useState('');
  const [debugTokens, setDebugTokens] = useState('');
  const [debugToolEvents, setDebugToolEvents] = useState<any[]>([]);
  const [debugResult, setDebugResult] = useState<any>(null);
  const [debugError, setDebugError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const debugTaskIdRef = useRef('');

  useEffect(() => {
    setEnabled(effectiveTool.enabled !== false);
    setBuiltinForAllBots(effectiveTool.builtinForAllBots === true);
    setPrompt(resolveToolPrompt(effectiveTool));
    setDebugInputText(stringifyJson(effectiveTool.debugInput));
    setFormError('');
  }, [effectiveTool]);

  const handleSave = () => {
    setFormError('');
    onSave({ enabled, builtinForAllBots, prompt: prompt.trim() || undefined });
  };

  const handleDebug = async () => {
    if (!agentId) {
      setDebugError('请先选择执行 Bot');
      return;
    }
    if (!toolKey) {
      setDebugError('缺少工具 ID，无法调试');
      return;
    }

    let input: any;
    try {
      input = JSON.parse(debugInputText.trim() || '{}');
    } catch {
      setDebugError('调试输入不是合法 JSON');
      return;
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      setDebugError('调试输入必须是 JSON 对象');
      return;
    }

    setIsDebugging(true);
    setDebugTokens('');
    setDebugToolEvents([]);
    setDebugResult(null);
    setDebugError('');
    setDebugStatus('创建调试任务…');

    const toolName = effectiveTool.name || toolKey;
    const debugPrompt = [
      `请立即调用工具「${toolName}」（toolId: ${toolKey}）进行调试。`,
      `使用以下参数输入直接发起 tool_call，不要输出任何解释或中间步骤：`,
      JSON.stringify(input, null, 2),
    ].join('\n\n');

    const controller = new AbortController();
    abortRef.current = controller;
    debugTaskIdRef.current = '';

    try {
      const created = await agentService.createAgentTask({ agentId, task: debugPrompt });
      debugTaskIdRef.current = created.taskId || '';
      setDebugStatus('任务已创建，等待执行…');

      await agentService.streamAgentTaskEvents({
        taskId: created.taskId,
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === 'token') {
            setDebugTokens((prev) => prev + String(event.payload?.token ?? ''));
          } else if (event.type === 'tool') {
            setDebugToolEvents((prev) => [...prev, event.payload ?? event]);
          } else if (event.type === 'result') {
            setDebugResult(event.payload ?? {});
            setDebugStatus('已完成');
          } else if (event.type === 'error') {
            setDebugError(String(event.payload?.error ?? event.payload?.message ?? '调试失败'));
            setDebugStatus('失败');
          } else if (event.type === 'status') {
            const status = String(event.payload?.status ?? '');
            if (status === 'succeeded') setDebugStatus('已完成');
            else if (status === 'failed') setDebugStatus('失败');
            else if (status === 'cancelled') setDebugStatus('已取消');
            else if (status) setDebugStatus(status);
          } else if (event.type === 'progress') {
            const step = String(event.payload?.step ?? '');
            if (step) setDebugStatus(step);
          }
        },
      });

      // 流结束后回查一次终态，兜底补全结果/错误
      try {
        const info = await agentService.getAgentTask(created.taskId);
        if (info?.status === 'succeeded') {
          setDebugStatus('已完成');
          if (!debugResult && info.resultSummary) setDebugResult(info.resultSummary);
        } else if (info?.status === 'failed') {
          setDebugError(info.error || '调试失败');
          setDebugStatus('失败');
        } else if (info?.status === 'cancelled') {
          setDebugStatus('已取消');
        }
      } catch {
        // 忽略回查失败
      }
    } catch (error) {
      if (controller.signal.aborted) {
        setDebugStatus('已取消');
      } else {
        setDebugError(error instanceof Error ? error.message : '调试失败，请稍后重试');
        setDebugStatus('失败');
      }
    } finally {
      setIsDebugging(false);
      abortRef.current = null;
    }
  };

  const handleCancelDebug = async () => {
    abortRef.current?.abort();
    const taskId = debugTaskIdRef.current;
    if (taskId) {
      try {
        await agentService.cancelAgentTask(taskId, '用户取消调试');
      } catch {
        // 忽略取消失败
      }
    }
    setIsDebugging(false);
    setDebugStatus('已取消');
  };

  return (
    <Sheet open onClose={onClose} title={effectiveTool.name} width="max-w-2xl">
      <div className="inline-flex rounded-lg border border-border bg-muted p-1">
        <button
          onClick={() => onTabChange('debug')}
          className={`px-4 py-1.5 text-sm rounded ${tab === 'debug' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-card'}`}
        >
          调试
        </button>
        <button
          onClick={() => onTabChange('settings')}
          className={`px-4 py-1.5 text-sm rounded ${tab === 'settings' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-card'}`}
        >
          设置
        </button>
      </div>

      <div className="mt-4">
        {tab === 'debug' ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{effectiveTool.description}</p>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">选择执行 Bot</label>
              <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} className="w-full">
                <option value="">选择 Bot...</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">默认调试输入（JSON）</label>
              <Textarea
                value={debugInputText}
                onChange={(e) => setDebugInputText(e.target.value)}
                className="font-mono text-xs"
                rows={8}
                placeholder='{"key": "value"}'
              />
            </div>

            {debugStatus && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">状态：</span>
                <Badge variant={debugStatus === '已完成' ? 'success' : debugStatus === '失败' ? 'error' : 'neutral'}>
                  {debugStatus}
                </Badge>
              </div>
            )}

            {debugToolEvents.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">工具调用</p>
                {debugToolEvents.map((evt, idx) => (
                  <div key={idx} className="rounded-md border border-border bg-muted px-3 py-2 text-xs">
                    <div className="font-medium text-foreground">{evt?.toolName || evt?.toolId || '工具调用'}</div>
                    <pre className="mt-1 whitespace-pre-wrap break-all text-muted-foreground">
                      {JSON.stringify(evt, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            )}

            {debugTokens && (
              <div className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
                <p className="mb-1 text-xs font-medium text-muted-foreground">响应内容</p>
                <pre className="whitespace-pre-wrap break-all">{debugTokens}</pre>
              </div>
            )}

            {debugResult && (
              <div className="rounded-md border border-success/30 bg-success/10 px-3 py-2 text-sm">
                <p className="mb-1 text-xs font-medium text-success">调试结果</p>
                <pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(debugResult, null, 2)}</pre>
              </div>
            )}

            {debugError && <div className="text-sm text-destructive">{debugError}</div>}

            <div className="flex justify-end gap-2">
              {isDebugging && (
                <Button variant="secondary" onClick={handleCancelDebug}>
                  取消
                </Button>
              )}
              <Button onClick={handleDebug} disabled={!agentId || isDebugging} loading={isDebugging}>
                {isDebugging ? '调试中…' : '开始调试'}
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

            <div className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">开启工具</p>
                <p className="text-xs text-muted-foreground">关闭后该工具将停止被 Agent 调用</p>
              </div>
              <input
                id="edit-tool-enabled"
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
              />
            </div>

            <div className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">全员 bot 默认内置</p>
                <p className="text-xs text-muted-foreground">
                  勾选后所有 bot（含专属助理）无需单独分配即可调用；运行时动态生效，取消勾选立即失效。不改写各 bot 自身的工具配置。
                </p>
              </div>
              <input
                id="edit-tool-builtin-for-all-bots"
                type="checkbox"
                checked={builtinForAllBots}
                onChange={(e) => setBuiltinForAllBots(e.target.checked)}
                className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">Prompt（可选）</label>
              <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={6} />
            </div>

            {formError && <div className="text-sm text-destructive">{formError}</div>}
            {saveError && <div className="text-sm text-destructive">保存失败: {saveError}</div>}

            <div className="flex justify-end">
              <Button onClick={handleSave} disabled={isSaving} loading={isSaving}>
                保存
              </Button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
};

export default Tools;
