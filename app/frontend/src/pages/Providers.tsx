import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from 'react-query';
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
} from '@heroicons/react/24/outline';
import { providerService } from '../services/providerService';
import { Provider, ProviderType, OfficialPreset } from '../types';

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

const Providers: React.FC = () => {
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<Provider | null>(null);
  const [testingProvider, setTestingProvider] = useState<Provider | null>(null);

  const { data: providers = [], isLoading } = useQuery('providers', providerService.list);
  const { data: presets = [] } = useQuery('provider-presets', providerService.getPresets);

  const invalidate = () => {
    queryClient.invalidateQueries('providers');
    queryClient.invalidateQueries('provider-presets');
  };

  const toggleMutation = useMutation(
    ({ id, status }: { id: string; status: 'active' | 'disabled' }) =>
      status === 'active' ? providerService.enable(id) : providerService.disable(id),
    { onSuccess: invalidate },
  );

  const deleteMutation = useMutation(providerService.remove, { onSuccess: invalidate });

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const activeCount = providers.filter((p) => p.status === 'active').length;
  const totalModels = providers.reduce((sum, p) => sum + p.supportedModels.length, 0);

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
      <div className="bg-white shadow rounded-lg overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">名称</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">协议类型</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">API Key</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">模型数</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">来源</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">状态</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">操作</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {providers.map((provider) => {
              const typeMeta = PROVIDER_TYPE_META[provider.type] || PROVIDER_TYPE_META['openai-compatible'];
              const presetLabel = presets.find((p) => p.key === provider.presetKey)?.label;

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
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${typeMeta.badge}`}>
                      {typeMeta.name}
                    </span>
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
                      onClick={() => setTestingProvider(provider)}
                      className="text-blue-600 hover:text-blue-900 mr-3"
                      title="连通性测试"
                    >
                      <PlayCircleIcon className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => {
                        setEditingProvider(provider);
                      }}
                      className="text-primary-600 hover:text-primary-900 mr-3"
                      title="编辑"
                    >
                      <PencilIcon className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => {
                        const target = provider.status === 'active' ? 'disabled' : 'active';
                        if (window.confirm(`确定要${target === 'active' ? '启用' : '禁用'}渠道 "${provider.name}" 吗？`)) {
                          toggleMutation.mutate({ id: provider.id, status: target });
                        }
                      }}
                      className="text-amber-600 hover:text-amber-900 mr-3"
                      title={provider.status === 'active' ? '禁用' : '启用'}
                    >
                      {provider.status === 'active' ? (
                        <XCircleIcon className="h-5 w-5" />
                      ) : (
                        <CheckCircleIcon className="h-5 w-5" />
                      )}
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`确定要删除渠道 "${provider.name}" 吗？此操作不可撤销。`)) {
                          deleteMutation.mutate(provider.id);
                        }
                      }}
                      className="text-red-600 hover:text-red-900"
                      title="删除"
                    >
                      <TrashIcon className="h-5 w-5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {providers.length === 0 && (
          <div className="text-center py-16">
            <GlobeAltIcon className="mx-auto h-12 w-12 text-gray-400" />
            <h3 className="mt-2 text-sm font-medium text-gray-900">暂无渠道</h3>
            <p className="mt-1 text-sm text-gray-500">点击"添加渠道"，从官方预设一键开通或手动创建自定义渠道</p>
          </div>
        )}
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
          onClose={() => setIsCreateOpen(false)}
          onCreated={() => {
            setIsCreateOpen(false);
            invalidate();
          }}
        />
      )}

      {/* 编辑渠道模态框 */}
      {editingProvider && (
        <ProviderEditModal
          provider={editingProvider}
          onClose={() => setEditingProvider(null)}
          onSaved={() => {
            setEditingProvider(null);
            invalidate();
          }}
        />
      )}

      {/* 连通性测试模态框 */}
      {testingProvider && (
        <ProviderTestModal
          provider={testingProvider}
          onClose={() => setTestingProvider(null)}
        />
      )}
    </div>
  );
};

// ============================================================
// 创建渠道模态框（支持预设 / 手动两种模式）
// ============================================================
const ProviderCreateModal: React.FC<{
  presets: OfficialPreset[];
  onClose: () => void;
  onCreated: () => void;
}> = ({ presets, onClose, onCreated }) => {
  const [mode, setMode] = useState<'preset' | 'manual'>('preset');
  const [selectedPresetKey, setSelectedPresetKey] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<ProviderType>('openai-compatible');
  const [baseUrl, setBaseUrl] = useState('');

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
      if (!name || !baseUrl || !apiKey) return;
      createManualMutation.mutate({ name, type, baseUrl, apiKey });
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
                      <div className="mt-1 text-xs text-gray-500">
                        {preset.formats.join(', ')} · {preset.modelCount} 个模型
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {selectedPreset && (
                <div className="bg-gray-50 rounded-lg p-3">
                  <p className="text-xs text-gray-600">
                    <span className="font-medium">默认地址：</span>{selectedPreset.baseUrl}
                  </p>
                  <p className="mt-1 text-xs text-gray-600">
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
                  协议类型 <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={type}
                  onChange={(e) => setType(e.target.value as ProviderType)}
                  className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value="openai-compatible">OpenAI 兼容 (chat/completions)</option>
                  <option value="anthropic">Anthropic (v1/messages)</option>
                  <option value="gemini">Gemini (generateContent)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Base URL <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
                  placeholder="https://api.example.com/v1"
                />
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
// 编辑渠道模态框
// ============================================================
const ProviderEditModal: React.FC<{
  provider: Provider;
  onClose: () => void;
  onSaved: () => void;
}> = ({ provider, onClose, onSaved }) => {
  const [name, setName] = useState(provider.name);
  const [type, setType] = useState<ProviderType>(provider.type);
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl);
  const [apiKey, setApiKey] = useState('');

  const updateMutation = useMutation(
    (dto: { name: string; type: ProviderType; baseUrl: string; apiKey?: string }) =>
      providerService.update(provider.id, dto),
    { onSuccess: onSaved },
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !baseUrl) return;
    updateMutation.mutate({
      name,
      type,
      baseUrl,
      ...(apiKey ? { apiKey } : {}),
    });
  };

  return (
    <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
      <div className="relative top-20 mx-auto p-6 border w-[520px] shadow-lg rounded-lg bg-white">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">编辑渠道</h3>
        <form onSubmit={handleSubmit} className="space-y-4">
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
            <label className="block text-sm font-medium text-gray-700 mb-1">协议类型</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ProviderType)}
              className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
            >
              <option value="openai-compatible">OpenAI 兼容</option>
              <option value="anthropic">Anthropic</option>
              <option value="gemini">Gemini</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Base URL <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
            />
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
              disabled={updateMutation.isLoading}
              className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 disabled:opacity-50"
            >
              {updateMutation.isLoading ? '保存中...' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================
// 连通性测试模态框
// ============================================================
const ProviderTestModal: React.FC<{
  provider: Provider;
  onClose: () => void;
}> = ({ provider, onClose }) => {
  const [selectedModelId, setSelectedModelId] = useState(provider.supportedModels[0] || '');
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  const testMutation = useMutation(
    () => providerService.test(provider.id, { modelId: selectedModelId || undefined }),
    {
      onSuccess: (data) => {
        setResult({ success: data.success, message: data.message || (data.success ? '连接成功' : '连接失败') });
      },
      onError: (error: any) => {
        setResult({
          success: false,
          message: error?.response?.data?.message || error?.message || '测试失败',
        });
      },
    },
  );

  return (
    <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
      <div className="relative top-20 mx-auto p-6 border w-[480px] shadow-lg rounded-lg bg-white">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">
          连通性测试 — {provider.name}
        </h3>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">测试模型</label>
            <select
              value={selectedModelId}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="block w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-primary-500 focus:border-primary-500"
            >
              {provider.supportedModels.length === 0 && (
                <option value="">无可用模型</option>
              )}
              {provider.supportedModels.map((modelId) => (
                <option key={modelId} value={modelId}>
                  {modelId}
                </option>
              ))}
            </select>
          </div>

          {result && (
            <div
              className={`rounded-lg p-4 ${
                result.success
                  ? 'bg-green-50 border border-green-200'
                  : 'bg-red-50 border border-red-200'
              }`}
            >
              <div className="flex items-center">
                {result.success ? (
                  <CheckCircleIcon className="h-5 w-5 text-green-600 mr-2" />
                ) : (
                  <XCircleIcon className="h-5 w-5 text-red-600 mr-2" />
                )}
                <span className={`text-sm font-medium ${result.success ? 'text-green-800' : 'text-red-800'}`}>
                  {result.success ? '连接成功' : '连接失败'}
                </span>
              </div>
              <p className="mt-2 text-sm text-gray-600">{result.message}</p>
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
            >
              关闭
            </button>
            <button
              type="button"
              onClick={() => testMutation.mutate()}
              disabled={testMutation.isLoading || provider.supportedModels.length === 0}
              className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 disabled:opacity-50"
            >
              {testMutation.isLoading ? '测试中...' : '开始测试'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Providers;
