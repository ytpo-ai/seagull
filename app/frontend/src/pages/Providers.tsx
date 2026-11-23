import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { Dialog } from '@headlessui/react';
import {
  CpuChipIcon,
  PlusIcon,
  PencilIcon,
  TrashIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  XCircleIcon,
  PlayCircleIcon,
  GlobeAltIcon,
  SparklesIcon,
  ChevronRightIcon,
  XMarkIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import { providerService } from '../services/providerService';
import { modelService } from '../services/modelService';
import { Provider, ProviderType, OfficialPreset, AIModel, TestProviderResult, WireProtocol } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

// ============================================================
// 渠道类型元信息
// ============================================================
const PROVIDER_TYPE_META: Record<ProviderType, { name: string; color: string; badge: string }> = {
  'openai-compatible': {
    name: 'OpenAI 兼容',
    color: '#10a37f',
    badge: 'bg-green-100 text-green-800',
  },
  anthropic: {
    name: 'Anthropic',
    color: '#d97757',
    badge: 'bg-orange-100 text-orange-800',
  },
  gemini: {
    name: 'Gemini',
    color: '#4285f4',
    badge: 'bg-blue-100 text-blue-800',
  },
};

// ============================================================
// Wire 协议元信息（展示用）
// ============================================================
const WIRE_PROTOCOL_ORDER: WireProtocol[] = ['anthropic-messages', 'openai-responses', 'chat-completions'];

const WIRE_PROTOCOL_META: Record<WireProtocol, { label: string; short: string; badge: BadgeVariant }> = {
  'anthropic-messages': { label: 'Anthropic Messages', short: 'Anthropic', badge: 'warning' },
  'openai-responses': { label: 'OpenAI Responses', short: 'Responses', badge: 'success' },
  'chat-completions': { label: 'Chat Completions', short: 'Chat', badge: 'info' },
};

const Providers: React.FC = () => {
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<Provider | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [toggleTarget, setToggleTarget] = useState<{ id: string; status: 'active' | 'disabled'; name: string } | null>(null);

  const { data: providers = [], isLoading } = useQuery('providers', providerService.list);
  const { data: presets = [] } = useQuery('provider-presets', providerService.getPresets);
  const { data: allModels = [] } = useQuery('all-models', modelService.getAvailableModels);

  const invalidate = () => {
    queryClient.invalidateQueries('providers');
    queryClient.invalidateQueries('provider-presets');
  };

  const toggleMutation = useMutation(
    ({ id, status }: { id: string; status: 'active' | 'disabled' }) =>
      status === 'active' ? providerService.enable(id) : providerService.disable(id),
    { onSuccess: invalidate },
  );

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const activeCount = providers.filter((p) => p.status === 'active').length;
  const totalModels = providers.reduce((sum, p) => sum + p.supportedModels.length, 0);
  const filteredProviders =
    statusFilter === 'all' ? providers : providers.filter((p) => p.status === statusFilter);

  return (
    <div className="space-y-6">
      {/* 页面标题 */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">渠道管理</h1>
          <p className="mt-1 text-sm text-gray-500">
            管理模型接入渠道（Provider），支持官方预设一键开通和自定义渠道，共 {providers.length} 个渠道
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-primary-600 hover:bg-primary-700"
        >
          <PlusIcon className="h-4 w-4 mr-2" />
          添加渠道
        </button>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg shadow p-4">
          <div className="flex items-center">
            <GlobeAltIcon className="h-8 w-8 text-blue-600" />
            <div className="ml-3">
              <p className="text-sm text-gray-500">渠道总数</p>
              <p className="text-2xl font-bold text-gray-900">{providers.length}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <div className="flex items-center">
            <CheckCircleIcon className="h-8 w-8 text-green-600" />
            <div className="ml-3">
              <p className="text-sm text-gray-500">活跃渠道</p>
              <p className="text-2xl font-bold text-gray-900">{activeCount}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <div className="flex items-center">
            <CpuChipIcon className="h-8 w-8 text-purple-600" />
            <div className="ml-3">
              <p className="text-sm text-gray-500">已接入模型</p>
              <p className="text-2xl font-bold text-gray-900">{totalModels}</p>
            </div>
          </div>
        </div>
      </div>

      {/* 渠道列表 */}
      <div className="bg-white shadow rounded-lg overflow-hidden">
        {/* 状态筛选 */}
        <div className="flex items-center gap-1.5 border-b border-gray-200 px-4 py-3">
          <span className="text-sm text-gray-500 mr-2">状态</span>
          {(
            [
              { key: 'all', label: '全部' },
              { key: 'active', label: '活跃' },
              { key: 'disabled', label: '禁用' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.key}
              onClick={() => setStatusFilter(opt.key)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                statusFilter === opt.key
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">名称</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">支持协议</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">API Key</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">模型数</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">来源</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">状态</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">操作</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {filteredProviders.map((provider) => {
              const typeMeta = PROVIDER_TYPE_META[provider.type] || PROVIDER_TYPE_META['openai-compatible'];
              const presetLabel = presets.find((p) => p.key === provider.presetKey)?.label;
              const protocols = providerWireProtocols(provider);

              return (
                <tr key={provider.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <span
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-white text-sm font-semibold mr-3"
                        style={{ backgroundColor: typeMeta.color }}
                      >
                        {provider.name.charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <div className="text-sm font-medium text-gray-900">{provider.name}</div>
                        <div className="text-xs text-gray-500 truncate max-w-xs">{provider.baseUrl}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex flex-wrap gap-1">
                      {protocols.length === 0 ? (
                        <span className="text-xs text-gray-400">—</span>
                      ) : (
                        protocols.map((p) => (
                          <Badge key={p} variant={WIRE_PROTOCOL_META[p].badge}>
                            {WIRE_PROTOCOL_META[p].short}
                          </Badge>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center space-x-1">
                      <code className="text-sm bg-gray-100 px-2 py-1 rounded">{provider.apiKeyHint}</code>
                      <span className="text-xs text-gray-400" title="API Key 已加密存储">(加密)</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {provider.supportedModels.length} 个
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {provider.presetKey ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800">
                        <SparklesIcon className="h-3 w-3 mr-1" />
                        {presetLabel || provider.presetKey}
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
                        自定义
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        provider.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {provider.status === 'active' ? (
                        <CheckCircleIcon className="h-3 w-3 mr-1" />
                      ) : (
                        <XCircleIcon className="h-3 w-3 mr-1" />
                      )}
                      {provider.status === 'active' ? '活跃' : '已禁用'}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <button
                      onClick={() => setEditingProvider(provider)}
                      className="inline-flex items-center text-primary-600 hover:text-primary-900"
                      title="编辑"
                    >
                      <PencilIcon className="h-4 w-4 mr-1" />
                      编辑
                    </button>
                    <button
                      onClick={() => {
                        const target = provider.status === 'active' ? 'disabled' : 'active';
                        setToggleTarget({ id: provider.id, status: target, name: provider.name });
                      }}
                      className="ml-3 inline-flex items-center text-amber-600 hover:text-amber-900"
                      title={provider.status === 'active' ? '禁用' : '启用'}
                    >
                      {provider.status === 'active' ? (
                        <XCircleIcon className="h-4 w-4 mr-1" />
                      ) : (
                        <CheckCircleIcon className="h-4 w-4 mr-1" />
                      )}
                      {provider.status === 'active' ? '禁用' : '启用'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {filteredProviders.length === 0 && (
          <div className="text-center py-16">
            <GlobeAltIcon className="mx-auto h-12 w-12 text-gray-400" />
            <h3 className="mt-2 text-sm font-medium text-gray-900">暂无渠道</h3>
            <p className="mt-1 text-sm text-gray-500">点击"添加渠道"，从官方预设一键开通或手动创建自定义渠道</p>
          </div>
        )}
        </div>
      </div>

      {/* 安全提示 */}
      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 flex items-start">
        <ExclamationTriangleIcon className="h-5 w-5 text-yellow-600 mr-3 mt-0.5 flex-shrink-0" />
        <div className="text-sm text-yellow-700">
          <p className="font-medium text-yellow-800">渠道 Key 说明</p>
          <p className="mt-1">
            渠道 API Key 采用 AES-256-GCM 加密存储，仅显示脱敏提示。Agent 级自定义 Key 可覆盖渠道 Key。
            禁用渠道后，绑定该渠道的 Agent 将无法执行模型调用。
          </p>
        </div>
      </div>

      {/* 创建渠道模态框 */}
      {isCreateOpen && (
        <ProviderCreateModal
          presets={presets}
          allModels={allModels}
          onClose={() => setIsCreateOpen(false)}
          onCreated={() => {
            setIsCreateOpen(false);
            invalidate();
          }}
        />
      )}

      {/* 编辑渠道抽屉 */}
      {editingProvider && (
        <ProviderEditDrawer
          provider={editingProvider}
          allModels={allModels}
          onClose={() => setEditingProvider(null)}
          onSaved={() => {
            setEditingProvider(null);
            invalidate();
          }}
          onDeleted={() => {
            setEditingProvider(null);
            invalidate();
          }}
        />
      )}

      {/* 启用/禁用二次确认 */}
      <ConfirmDialog
        open={!!toggleTarget}
        onClose={() => setToggleTarget(null)}
        onConfirm={() => {
          if (toggleTarget) {
            toggleMutation.mutate(toggleTarget);
            setToggleTarget(null);
          }
        }}
        title={`${toggleTarget?.status === 'active' ? '启用' : '禁用'}渠道`}
        description={`确定要${toggleTarget?.status === 'active' ? '启用' : '禁用'}渠道「${toggleTarget?.name}」吗？`}
        confirmText={toggleTarget?.status === 'active' ? '启用' : '禁用'}
        variant={toggleTarget?.status === 'active' ? 'default' : 'danger'}
        loading={toggleMutation.isLoading}
      />
    </div>
  );
};

// ============================================================
// 模型多选组件（从 LLM 模型库筛选添加/移除）
// ============================================================
const ModelMultiSelect: React.FC<{
  availableModels: AIModel[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}> = ({ availableModels, selectedIds, onChange }) => {
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');

  const providers = useMemo(() => {
    const set = new Set<string>();
    availableModels.forEach((m) => set.add(m.provider));
    return Array.from(set).sort();
  }, [availableModels]);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return availableModels.filter((m) => {
      const matchProvider = providerFilter === 'all' || m.provider === providerFilter;
      const matchSearch =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.model || '').toLowerCase().includes(q);
      return matchProvider && matchSearch;
    });
  }, [availableModels, search, providerFilter]);

  const selectedModels = availableModels.filter((m) => selectedIds.includes(m.id));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900">支持的模型</h3>
        <span className="text-xs text-gray-500">{selectedIds.length} 个</span>
      </div>

      {/* 已选模型 */}
      <div className="flex flex-wrap gap-2">
        {selectedModels.length === 0 && (
          <p className="text-xs text-gray-400">尚未添加模型，请从下方模型库选择</p>
        )}
        {selectedModels.map((m) => (
          <span
            key={m.id}
            className="inline-flex items-center gap-1 rounded-full bg-primary-50 px-2.5 py-1 text-xs font-medium text-primary-700"
          >
            {m.name}
            <button
              type="button"
              onClick={() => onChange(selectedIds.filter((id) => id !== m.id))}
              className="text-primary-400 hover:text-primary-700"
              title="移除"
            >
              <XMarkIcon className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>

      {/* 从模型库添加 */}
      <div className="space-y-2">
        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索模型名称 / ID..."
            className="w-full rounded-md border border-gray-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setProviderFilter('all')}
            className={`px-2 py-0.5 rounded-full text-xs font-medium ${
              providerFilter === 'all' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            全部
          </button>
          {providers.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProviderFilter(p)}
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                providerFilter === p ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="max-h-48 overflow-y-auto rounded-md border border-gray-200 divide-y divide-gray-100">
          {candidates.length === 0 && <p className="p-3 text-xs text-gray-400">无匹配模型</p>}
          {candidates.map((m) => {
            const added = selectedIds.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                disabled={added}
                onClick={() => onChange([...selectedIds, m.id])}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50 disabled:opacity-50"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-gray-700 truncate">{m.name}</span>
                  <span className="text-xs text-gray-400 font-mono truncate">{m.id}</span>
                </span>
                {added ? (
                  <CheckCircleIcon className="h-4 w-4 text-primary-600 flex-shrink-0" />
                ) : (
                  <PlusIcon className="h-4 w-4 text-gray-300 flex-shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 多协议 Endpoints 编辑器
// ============================================================
/** 渠道已配置的 wire 协议列表（按标准顺序，过滤空 baseUrl）。 */
function providerWireProtocols(provider: Provider): WireProtocol[] {
  const map = endpointsValueOf(provider);
  return WIRE_PROTOCOL_ORDER.filter((p) => {
    const v = map[p];
    return v !== undefined && String(v).trim() !== '';
  });
}

/** 预设「协议 → baseUrl」端点列表（用于创建页展示）。 */
function presetWireEndpoints(preset: OfficialPreset): Array<{ protocol: WireProtocol; baseUrl: string }> {
  if (preset.endpoints && Object.keys(preset.endpoints).length > 0) {
    return WIRE_PROTOCOL_ORDER
      .filter((p) => preset.endpoints![p])
      .map((p) => ({ protocol: p, baseUrl: preset.endpoints![p].baseUrl }));
  }
  const out: Array<{ protocol: WireProtocol; baseUrl: string }> = [];
  for (const f of preset.formats) {
    const p = f === 'anthropic' ? 'anthropic-messages' : f === 'gemini' ? null : 'chat-completions';
    if (p) out.push({ protocol: p as WireProtocol, baseUrl: preset.baseUrl });
  }
  return out;
}

/** 把「协议 → baseUrl」映射转成提交 DTO（endpoints + 派生的 type/baseUrl 兼容字段）。 */
function toEndpointsDto(endpoints: Record<string, string>): {
  endpoints?: Record<string, { baseUrl: string }>;
  type: ProviderType;
  baseUrl: string;
} {
  const entries = Object.entries(endpoints).filter(([, baseUrl]) => String(baseUrl).trim() !== '');
  const endpointMap: Record<string, { baseUrl: string }> = {};
  for (const [protocol, baseUrl] of entries) endpointMap[protocol] = { baseUrl: String(baseUrl).trim() };
  const firstProtocol = entries[0]?.[0] as WireProtocol | undefined;
  const type: ProviderType = firstProtocol === 'anthropic-messages' ? 'anthropic' : 'openai-compatible';
  const baseUrl = String(entries[0]?.[1] ?? '').trim();
  return {
    ...(entries.length > 0 ? { endpoints: endpointMap } : {}),
    type,
    baseUrl,
  };
}

/** 从 Provider 派生「协议 → baseUrl」映射（存量渠道按 type/baseUrl 回退单协议）。 */
function endpointsValueOf(provider: Provider): Record<string, string> {
  const map: Record<string, string> = {};
  if (provider.endpoints && typeof provider.endpoints === 'object') {
    for (const [protocol, endpoint] of Object.entries(provider.endpoints)) {
      if (endpoint && typeof endpoint === 'object') map[protocol] = String((endpoint as { baseUrl?: string }).baseUrl ?? '');
      else map[protocol] = String(endpoint ?? '');
    }
    return map;
  }
  const protocol = provider.type === 'anthropic' ? 'anthropic-messages' : provider.type === 'gemini' ? '' : 'chat-completions';
  if (protocol && provider.baseUrl) map[protocol] = provider.baseUrl;
  return map;
}

function AddProtocolDialog({ remaining, onCancel, onConfirm }: {
  remaining: WireProtocol[];
  onCancel: () => void;
  onConfirm: (protocol: WireProtocol, baseUrl: string) => void;
}) {
  const [protocol, setProtocol] = useState<WireProtocol>(remaining[0] ?? 'anthropic-messages');
  const [baseUrl, setBaseUrl] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    const url = baseUrl.trim();
    if (!url) {
      setError('请填写 base URL');
      return;
    }
    onConfirm(protocol, url);
  };

  return (
    <Dialog as="div" className="relative z-[60]" open={true} onClose={onCancel}>
      <div className="fixed inset-0 bg-black/50" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="w-full max-w-sm rounded-xl bg-card border border-border shadow-xl p-5">
          <Dialog.Title className="text-base font-semibold text-foreground">添加协议端点</Dialog.Title>
          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                协议 <span className="text-destructive">*</span>
              </label>
              <Select value={protocol} onChange={(e) => setProtocol(e.target.value as WireProtocol)}>
                {remaining.map((p) => (
                  <option key={p} value={p}>{WIRE_PROTOCOL_META[p].label}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                Base URL <span className="text-destructive">*</span>
              </label>
              <Input
                value={baseUrl}
                onChange={(e) => { setBaseUrl(e.target.value); setError(''); }}
                placeholder="https://api.example.com"
                autoFocus
              />
              {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onCancel}>取消</Button>
            <Button type="button" variant="primary" size="sm" onClick={submit}>添加</Button>
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}

function EndpointsEditor({ value, onChange }: {
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}) {
  const [adding, setAdding] = useState(false);

  const protocols = WIRE_PROTOCOL_ORDER.filter((p) => p in value);
  const remaining = WIRE_PROTOCOL_ORDER.filter((p) => !(p in value));

  const setBaseUrl = (protocol: WireProtocol, baseUrl: string) => {
    onChange({ ...value, [protocol]: baseUrl });
  };
  const remove = (protocol: WireProtocol) => {
    const next = { ...value };
    delete next[protocol];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      {protocols.length === 0 && (
        <p className="text-xs text-muted-foreground">尚未配置协议端点，点击下方「添加协议」开始。</p>
      )}
      {protocols.map((protocol) => {
        const meta = WIRE_PROTOCOL_META[protocol];
        return (
          <div key={protocol} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
            <Badge variant={meta.badge}>{meta.short}</Badge>
            <Input
              value={value[protocol] ?? ''}
              onChange={(e) => setBaseUrl(protocol, e.target.value)}
              placeholder="https://…"
              className="flex-1 min-w-0"
            />
            <button
              type="button"
              onClick={() => remove(protocol)}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
              title={`移除 ${meta.label}`}
              aria-label={`移除 ${meta.label}`}
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        );
      })}

      <div className="flex items-center justify-between pt-1">
        {remaining.length > 0 ? (
          <Button type="button" variant="secondary" size="sm" onClick={() => setAdding(true)}>
            <PlusIcon className="h-4 w-4" />
            添加协议
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">已配置全部协议</span>
        )}
      </div>

      {adding && (
        <AddProtocolDialog
          remaining={remaining}
          onCancel={() => setAdding(false)}
          onConfirm={(protocol, baseUrl) => {
            onChange({ ...value, [protocol]: baseUrl });
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}

// ============================================================
// 创建渠道模态框（支持预设 / 手动两种模式）
// ============================================================
const ProviderCreateModal: React.FC<{
  presets: OfficialPreset[];
  allModels: AIModel[];
  onClose: () => void;
  onCreated: () => void;
}> = ({ presets, allModels, onClose, onCreated }) => {
  const [mode, setMode] = useState<'preset' | 'manual'>('preset');
  const [selectedPresetKey, setSelectedPresetKey] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [name, setName] = useState('');
  const [endpoints, setEndpoints] = useState<Record<string, string>>({});
  const [supportedModels, setSupportedModels] = useState<string[]>([]);

  const createFromPresetMutation = useMutation(providerService.createFromPreset, {
    onSuccess: onCreated,
  });
  const createManualMutation = useMutation(providerService.create, {
    onSuccess: onCreated,
  });

  const selectedPreset = presets.find((p) => p.key === selectedPresetKey);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'preset') {
      if (!selectedPresetKey || !apiKey) return;
      createFromPresetMutation.mutate({ presetKey: selectedPresetKey, apiKey });
    } else {
      const dto = toEndpointsDto(endpoints);
      if (!name || !dto.baseUrl || !apiKey) return;
      createManualMutation.mutate({ name, ...dto, apiKey, supportedModels });
    }
  };

  const isLoading = createFromPresetMutation.isLoading || createManualMutation.isLoading;

  return (
    <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
      <div className="relative top-20 mx-auto p-6 border w-[640px] shadow-lg rounded-lg bg-white">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">添加渠道</h3>

        {/* 模式切换 */}
        <div className="flex gap-2 mb-5 border-b border-gray-200">
          <button
            onClick={() => setMode('preset')}
            className={`px-4 py-2 text-sm font-medium border-b-2 ${
              mode === 'preset'
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <SparklesIcon className="h-4 w-4 inline mr-1" />
            从官方预设创建
          </button>
          <button
            onClick={() => setMode('manual')}
            className={`px-4 py-2 text-sm font-medium border-b-2 ${
              mode === 'manual'
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            手动创建
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'preset' ? (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  选择官方预设 <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto">
                  {presets.map((preset) => (
                    <button
                      type="button"
                      key={preset.key}
                      onClick={() => setSelectedPresetKey(preset.key)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        selectedPresetKey === preset.key
                          ? 'border-primary-600 bg-primary-50'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-900">{preset.label}</span>
                        <ChevronRightIcon className="h-4 w-4 text-gray-400" />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-gray-500">
                        {presetWireEndpoints(preset).map((e) => (
                          <Badge key={e.protocol} variant={WIRE_PROTOCOL_META[e.protocol].badge}>
                            {WIRE_PROTOCOL_META[e.protocol].short}
                          </Badge>
                        ))}
                        <span>· {preset.modelCount} 个模型</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {selectedPreset && (
                <div className="bg-gray-50 rounded-lg p-3 space-y-2">
                  <div>
                    <p className="text-xs font-medium text-gray-600 mb-1">开通的协议端点</p>
                    <div className="space-y-1">
                      {presetWireEndpoints(selectedPreset).map((e) => (
                        <div key={e.protocol} className="flex items-center gap-2 text-xs">
                          <Badge variant={WIRE_PROTOCOL_META[e.protocol].badge}>
                            {WIRE_PROTOCOL_META[e.protocol].short}
                          </Badge>
                          <code className="text-gray-600 truncate">{e.baseUrl}</code>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-gray-600">
                    <span className="font-medium">模型预览：</span>
                    {selectedPreset.models.slice(0, 5).map((m) => m.name).join(', ')}
                    {selectedPreset.models.length > 5 ? ' 等...' : ''}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  渠道名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                  placeholder="例如: 我的 OpenAI 代理"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  协议 Endpoints <span className="text-red-500">*</span>
                </label>
                <EndpointsEditor value={endpoints} onChange={setEndpoints} />
                <p className="mt-1 text-xs text-gray-500">点击「添加协议」逐个配置，可同时配置多个协议端点</p>
              </div>
            </>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              API Key <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              required
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              placeholder="sk-..."
            />
            <p className="mt-1 text-xs text-gray-500">API Key 将加密存储，仅保留脱敏提示</p>
          </div>

          {mode === 'manual' && (
            <div className="border-t border-gray-100 pt-4">
              <ModelMultiSelect
                availableModels={allModels}
                selectedIds={supportedModels}
                onChange={setSupportedModels}
              />
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 disabled:opacity-50"
            >
              {isLoading ? '创建中...' : '创建渠道'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================
// 编辑渠道抽屉（右侧抽屉，含测试/删除）
// ============================================================
const ProviderEditDrawer: React.FC<{
  provider: Provider;
  allModels: AIModel[];
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}> = ({ provider, allModels, onClose, onSaved, onDeleted }) => {
  const [name, setName] = useState(provider.name);
  const [endpoints, setEndpoints] = useState<Record<string, string>>(() => endpointsValueOf(provider));
  const [apiKey, setApiKey] = useState('');
  const [supportedModels, setSupportedModels] = useState<string[]>(provider.supportedModels || []);
  const [activeTab, setActiveTab] = useState<'basic' | 'models'>('basic');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [testModelId, setTestModelId] = useState(provider.supportedModels[0] || '');
  const [testResult, setTestResult] = useState<TestProviderResult | null>(null);

  const updateMutation = useMutation(
    (dto: { name: string; type: ProviderType; baseUrl: string; apiKey?: string; supportedModels: string[] }) =>
      providerService.update(provider.id, dto),
    { onSuccess: onSaved },
  );

  const deleteMutation = useMutation(providerService.remove, { onSuccess: onDeleted });

  const testMutation = useMutation(
    () => providerService.test(provider.id, { modelId: testModelId || undefined }),
    {
      onSuccess: (data) => setTestResult(data),
      onError: (error: any) => {
        setTestResult({
          success: false,
          message: error?.response?.data?.message || error?.message || '测试失败',
        });
      },
    },
  );

  const handleSave = () => {
    const dto = toEndpointsDto(endpoints);
    if (!name || !dto.baseUrl) return;
    updateMutation.mutate({
      name,
      ...dto,
      supportedModels,
      ...(apiKey ? { apiKey } : {}),
    });
  };

  const handleDelete = () => {
    setConfirmDelete(true);
  };

  return (
    <div className="fixed inset-0 z-50">
      <button
        className="absolute inset-0 bg-black/30"
        onClick={onClose}
        aria-label="关闭抽屉"
      />
      <aside className="absolute right-0 top-0 h-full w-full max-w-xl overflow-y-auto bg-white shadow-2xl flex flex-col">
        {/* 头部 + Tab */}
        <div className="sticky top-0 z-10 bg-white border-b border-gray-200">
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-gray-900">编辑渠道</h2>
              <p className="text-xs text-gray-500">{provider.name}</p>
            </div>
            <button
              onClick={onClose}
              className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              aria-label="关闭"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
          <div className="flex">
            <button
              onClick={() => setActiveTab('basic')}
              className={`flex-1 py-3 text-sm font-medium border-b-2 -mb-px ${
                activeTab === 'basic'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              基础信息
            </button>
            <button
              onClick={() => setActiveTab('models')}
              className={`flex-1 py-3 text-sm font-medium border-b-2 -mb-px ${
                activeTab === 'models'
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              支持模型
            </button>
          </div>
        </div>

        {/* 内容 */}
        <div className="flex-1 p-5">
          {activeTab === 'basic' && (
            <section className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  渠道名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">协议 Endpoints</label>
                <EndpointsEditor value={endpoints} onChange={setEndpoints} />
                <p className="mt-1 text-xs text-gray-500">点击「添加协议」逐个配置，可同时配置多个协议端点</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                  placeholder="留空表示不修改"
                />
                <p className="mt-1 text-xs text-gray-500">
                  当前 Key：{provider.apiKeyHint}（留空表示不修改）
                </p>
              </div>
            </section>
          )}

          {activeTab === 'models' && (
            <div className="space-y-6">
              <ModelMultiSelect
                availableModels={allModels}
                selectedIds={supportedModels}
                onChange={setSupportedModels}
              />

              {/* 连通性测试 */}
              <section className="border-t border-gray-100 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-900">连通性测试</h3>
              {testResult && (
                <span className={`text-xs font-medium ${testResult.success ? 'text-green-600' : 'text-red-600'}`}>
                  {testResult.success ? '通过' : '失败'}
                </span>
              )}
            </div>

            {supportedModels.length === 0 ? (
              <p className="text-xs text-gray-400">请先在上方「支持的模型」中添加至少一个模型</p>
            ) : (
              <>
                <div className="flex gap-2">
                  <select
                    value={testModelId}
                    onChange={(e) => setTestModelId(e.target.value)}
                    className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                  >
                    {supportedModels.map((id) => {
                      const m = allModels.find((x) => x.id === id);
                      return (
                        <option key={id} value={id}>
                          {m?.name || id}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setTestResult(null);
                      testMutation.mutate();
                    }}
                    disabled={testMutation.isLoading}
                    className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50"
                  >
                    {testMutation.isLoading ? (
                      '测试中...'
                    ) : (
                      <>
                        <PlayCircleIcon className="h-4 w-4 mr-1" />
                        测试
                      </>
                    )}
                  </button>
                </div>

                {testResult && (
                  <div
                    className={`rounded-md p-3 text-sm ${
                      testResult.success
                        ? 'bg-green-50 border border-green-200 text-green-800'
                        : 'bg-red-50 border border-red-200 text-red-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-medium">
                      {testResult.success ? (
                        <CheckCircleIcon className="h-4 w-4 text-green-600" />
                      ) : (
                        <XCircleIcon className="h-4 w-4 text-red-600" />
                      )}
                      {testResult.success ? '连接成功' : '连接失败'}
                      {testResult.latencyMs != null && (
                        <span className="ml-2 text-xs font-normal text-gray-500">{testResult.latencyMs}ms</span>
                      )}
                      {testResult.tokens != null && (
                        <span className="text-xs font-normal text-gray-500">· {testResult.tokens} tokens</span>
                      )}
                    </div>
                    {testResult.message && <p className="mt-1 break-words">{testResult.message}</p>}
                  </div>
                )}
              </>
            )}
          </section>
            </div>
          )}
        </div>

        {/* 底部操作 */}
        <div className="sticky bottom-0 flex items-center justify-between border-t border-gray-200 bg-white px-5 py-4">
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleteMutation.isLoading}
            className="inline-flex items-center px-3 py-2 border border-red-200 text-sm font-medium rounded-md text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            <TrashIcon className="h-4 w-4 mr-1" />
            删除
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={updateMutation.isLoading}
              className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 disabled:opacity-50"
            >
              {updateMutation.isLoading ? '保存中...' : '保存'}
            </button>
          </div>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          deleteMutation.mutate(provider.id);
          setConfirmDelete(false);
        }}
        title="删除渠道"
        description={`确定要删除渠道「${provider.name}」吗？此操作不可撤销。`}
        confirmText="删除"
        variant="danger"
        loading={deleteMutation.isLoading}
      />
    </div>
  );
};

export default Providers;
