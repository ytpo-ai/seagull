import React, { useState, useMemo, useEffect, Fragment } from 'react';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { Dialog, Menu, Transition } from '@headlessui/react';
import {
  ArrowPathIcon,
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
  MagnifyingGlassIcon,
  EllipsisHorizontalIcon,
  PowerIcon,
} from '@heroicons/react/24/outline';
import { providerService } from '../services/providerService';
import { modelService } from '../services/modelService';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { Provider, ProviderType, OfficialPreset, TestProviderResult, WireProtocol } from '../types';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Sheet } from '../components/ui/Sheet';
import { useToast } from '../hooks/useToast';
import Toast from '../components/Toast';

// ============================================================
// 渠道类型元信息（name 用于展示，color 为官方品牌色用于头像）
// ============================================================
const PROVIDER_TYPE_META: Record<ProviderType, { name: string; color: string }> = {
  'openai-compatible': { name: 'OpenAI 兼容', color: '#10a37f' },
  anthropic: { name: 'Anthropic', color: '#d97757' },
  gemini: { name: 'Gemini', color: '#4285f4' },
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

type ProviderSort = 'name' | 'status' | 'createdAt' | 'updatedAt';

function errorMessage(error: unknown, fallback: string): string {
  const e = error as { response?: { data?: { message?: string } }; message?: string };
  return e?.response?.data?.message || e?.message || fallback;
}

function formatDate(value?: string): string {
  return value ? new Date(value).toLocaleString('zh-CN') : '—';
}

const Providers: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast, showToast, clearToast } = useToast();

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<Provider | null>(null);
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'disabled'>('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState<ProviderSort>('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [toggleTarget, setToggleTarget] = useState<{ id: string; status: 'active' | 'disabled'; name: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Provider | null>(null);

  // 全量列表（仅用于统计卡片；渠道为配置类实体、数量少）
  const { data: allProviders = [] } = useQuery('providers', providerService.list);
  const { data: presets = [] } = useQuery('provider-presets', providerService.getPresets);

  const pagedQuery = useQuery(
    ['providers-paged', statusFilter, debouncedSearch, sort, order, page, pageSize],
    () => providerService.listPaged({
      status: statusFilter || undefined,
      search: debouncedSearch || undefined,
      sort,
      order,
      page,
      pageSize,
    }),
    { keepPreviousData: true },
  );

  const providers: Provider[] = pagedQuery.data?.items ?? [];
  const total = pagedQuery.data?.total ?? 0;
  const totalPages = pagedQuery.data?.totalPages ?? 1;
  const hasActiveFilters = Boolean(statusFilter || debouncedSearch);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchKeyword.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchKeyword]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, debouncedSearch, pageSize]);

  const invalidate = () => {
    queryClient.invalidateQueries('providers');
    queryClient.invalidateQueries('providers-paged');
    queryClient.invalidateQueries('provider-presets');
  };

  const toggleMutation = useMutation(
    ({ id, status }: { id: string; status: 'active' | 'disabled' }) =>
      status === 'active' ? providerService.enable(id) : providerService.disable(id),
    {
      onSuccess: (_data, variables) => {
        invalidate();
        showToast('success', variables.status === 'active' ? '渠道已启用' : '渠道已禁用');
      },
      onError: (error) => {
        showToast('error', errorMessage(error, '操作失败，请稍后重试'));
      },
    },
  );

  const deleteMutation = useMutation(providerService.remove, {
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
      setEditingProvider(null);
      showToast('success', '渠道已删除');
    },
    onError: (error) => {
      showToast('error', errorMessage(error, '删除失败，请稍后重试'));
    },
  });

  const activeCount = allProviders.filter((p) => p.status === 'active').length;
  // 与模型管理页「共 N 个模型」同口径：已接入（有 Key 渠道 supportedModels 去重）模型数
  const { data: accessedModelCount = 0 } = useQuery(
    'accessed-model-count',
    () => modelService.searchModels({ accessed: true, page: 1, pageSize: 1 }).then((r) => r.total),
  );

  return (
    <div className="space-y-6">
      {toast && <Toast toast={toast} onClose={clearToast} />}

      {/* 页面标题 */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">渠道管理</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            管理模型接入渠道（Provider），支持官方预设一键开通和自定义渠道
          </p>
        </div>
        <Button variant="primary" onClick={() => setIsCreateOpen(true)}>
          <PlusIcon className="h-4 w-4" />
          添加渠道
        </Button>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <GlobeAltIcon className="h-8 w-8 text-primary" />
            <div>
              <p className="text-sm text-muted-foreground">渠道总数</p>
              <p className="text-2xl font-bold text-foreground">{allProviders.length}</p>
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <CheckCircleIcon className="h-8 w-8 text-success" />
            <div>
              <p className="text-sm text-muted-foreground">活跃渠道</p>
              <p className="text-2xl font-bold text-foreground">{activeCount}</p>
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <CpuChipIcon className="h-8 w-8 text-info" />
            <div>
              <p className="text-sm text-muted-foreground">已接入模型</p>
              <p className="text-2xl font-bold text-foreground">{accessedModelCount}</p>
            </div>
          </div>
        </div>
      </div>

      {/* 渠道列表 */}
      <section className="rounded-lg border border-border bg-card p-5 shadow-sm">
        {/* 工具条：搜索 + 筛选 + 排序 + 分页大小 */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="w-64">
            <Input
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="搜索名称 / Base URL"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | 'active' | 'disabled')}
          >
            <option value="">全部状态</option>
            <option value="active">活跃</option>
            <option value="disabled">禁用</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as ProviderSort)}>
            <option value="createdAt">按创建时间</option>
            <option value="name">按名称</option>
            <option value="status">按状态</option>
            <option value="updatedAt">按更新时间</option>
          </Select>
          <Select value={order} onChange={(e) => setOrder(e.target.value as 'asc' | 'desc')}>
            <option value="desc">降序</option>
            <option value="asc">升序</option>
          </Select>
          <Select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            <option value={10}>每页 10 条</option>
            <option value={20}>每页 20 条</option>
            <option value={50}>每页 50 条</option>
          </Select>
        </div>

        <div className="mb-3 text-xs text-muted-foreground">共 {total} 条</div>

        {pagedQuery.isError ? (
          <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
            <span>渠道列表加载失败：{errorMessage(pagedQuery.error, '未知错误')}</span>
            <Button variant="secondary" size="sm" onClick={() => pagedQuery.refetch()}>重试</Button>
          </div>
        ) : pagedQuery.isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">加载渠道中...</div>
        ) : providers.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            {hasActiveFilters ? '未找到匹配的渠道。' : '暂无渠道，点击右上角「添加渠道」。'}
            {hasActiveFilters && (
              <div className="mt-3">
                <Button
                  variant="secondary"
                  onClick={() => { setSearchKeyword(''); setStatusFilter(''); }}
                >
                  清空筛选条件
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">名称</th>
                  <th className="py-2 pr-3 font-medium">支持协议</th>
                  <th className="py-2 pr-3 font-medium">模型数</th>
                  <th className="py-2 pr-3 font-medium">来源</th>
                  <th className="py-2 pr-3 font-medium">状态</th>
                  <th className="py-2 pr-3 font-medium">创建时间</th>
                  <th className="py-2 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {providers.map((provider) => {
                  const typeMeta = PROVIDER_TYPE_META[provider.type] || PROVIDER_TYPE_META['openai-compatible'];
                  const presetLabel = presets.find((p) => p.key === provider.presetKey)?.label;
                  const protocols = providerWireProtocols(provider);

                  return (
                    <tr key={provider.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-3">
                          <span
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white"
                            style={{ backgroundColor: typeMeta.color }}
                          >
                            {provider.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <button
                              onClick={() => setEditingProvider(provider)}
                              className="block max-w-full truncate text-left font-medium text-foreground hover:text-primary"
                              title="编辑渠道"
                            >
                              {provider.name}
                            </button>
                            <div className="truncate text-xs text-muted-foreground">{provider.baseUrl}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {protocols.length === 0 ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : (
                            protocols.map((p) => (
                              <Badge key={p} variant={WIRE_PROTOCOL_META[p].badge}>
                                {WIRE_PROTOCOL_META[p].short}
                              </Badge>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium text-foreground">{provider.supportedModels?.length || 0}</span>
                        <span className="ml-1 text-xs text-muted-foreground">个</span>
                      </td>
                      <td className="py-2.5 pr-3">
                        {provider.presetKey ? (
                          <Badge variant="violet">{presetLabel || provider.presetKey}</Badge>
                        ) : (
                          <Badge variant="neutral">自定义</Badge>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={provider.status === 'active' ? 'success' : 'neutral'}>
                          {provider.status === 'active' ? '活跃' : '已禁用'}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-muted-foreground">{formatDate(provider.createdAt)}</td>
                      <td className="py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => {
                              const target = provider.status === 'active' ? 'disabled' : 'active';
                              setToggleTarget({ id: provider.id, status: target, name: provider.name });
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                            title={provider.status === 'active' ? '禁用' : '启用'}
                          >
                            <PowerIcon className="h-4 w-4" />
                            {provider.status === 'active' ? '禁用' : '启用'}
                          </button>
                          <Menu as="div" className="relative">
                            <Menu.Button
                              className="inline-flex items-center justify-center gap-1.5 rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                              title="更多操作"
                            >
                              <EllipsisHorizontalIcon className="h-4 w-4" />
                            </Menu.Button>
                            <Transition
                              as={Fragment}
                              enter="transition ease-out duration-100"
                              enterFrom="transform opacity-0 scale-95"
                              enterTo="transform opacity-100 scale-100"
                              leave="transition ease-in duration-75"
                              leaveFrom="transform opacity-100 scale-100"
                              leaveTo="transform opacity-0 scale-95"
                            >
                              <Menu.Items className="absolute right-0 z-10 mt-1 w-36 origin-top-right rounded-md bg-card py-1 shadow-lg ring-1 ring-black/5 focus:outline-none">
                                <Menu.Item>
                                  {({ active }) => (
                                    <button
                                      onClick={() => setEditingProvider(provider)}
                                      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${active ? 'bg-muted' : ''}`}
                                    >
                                      <PencilIcon className="h-4 w-4" />
                                      编辑
                                    </button>
                                  )}
                                </Menu.Item>
                                <Menu.Item>
                                  {({ active }) => (
                                    <button
                                      onClick={() => setDeleteTarget(provider)}
                                      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-destructive ${active ? 'bg-destructive/10' : ''}`}
                                    >
                                      <TrashIcon className="h-4 w-4" />
                                      删除
                                    </button>
                                  )}
                                </Menu.Item>
                              </Menu.Items>
                            </Transition>
                          </Menu>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!pagedQuery.isLoading && total > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">第 {page}/{totalPages} 页</p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPage(1)} disabled={page === 1}>首页</Button>
              <Button variant="secondary" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>上一页</Button>
              <Button variant="secondary" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>下一页</Button>
              <Button variant="secondary" size="sm" onClick={() => setPage(totalPages)} disabled={page === totalPages}>末页</Button>
            </div>
          </div>
        )}
      </section>

      {/* 安全提示 */}
      <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 p-4">
        <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
        <div className="text-sm">
          <p className="font-medium text-foreground">渠道 Key 说明</p>
          <p className="mt-1 text-muted-foreground">
            渠道 API Key 采用 AES-256-GCM 加密存储，仅显示脱敏提示。Agent 级自定义 Key 可覆盖渠道 Key。
            禁用渠道后，绑定该渠道的 Agent 将无法执行模型调用。
          </p>
        </div>
      </div>

      {/* 创建渠道弹窗 */}
      {isCreateOpen && (
        <ProviderCreateModal
          presets={presets}
          showToast={showToast}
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
          showToast={showToast}
          onClose={() => setEditingProvider(null)}
          onSaved={() => {
            setEditingProvider(null);
            invalidate();
          }}
          onUnbound={() => {
            setEditingProvider((prev) => (prev ? { ...prev, presetKey: undefined } : prev));
            invalidate();
          }}
          onRequestDelete={() => setDeleteTarget(editingProvider)}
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

      {/* 删除二次确认 */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
        title="删除渠道"
        description={`确定要删除渠道「${deleteTarget?.name}」吗？此操作不可撤销。`}
        confirmText="删除"
        variant="danger"
        loading={deleteMutation.isLoading}
      />
    </div>
  );
};

// ============================================================
// 模型多选组件（从 LLM 模型库筛选添加/移除）
// ============================================================
const ModelMultiSelect: React.FC<{
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}> = ({ selectedIds, onChange }) => {
  const [searchInput, setSearchInput] = useState('');
  const [familyFilter, setFamilyFilter] = useState<string>('all');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data: providerOptions = [] } = useQuery(
    ['model-providers', familyFilter],
    () => modelService.getModelProviders(familyFilter === 'all' ? undefined : familyFilter),
  );
  const { data: familyOptions = [] } = useQuery('model-families', modelService.getModelFamilies);

  const { data: selectedModels = [] } = useQuery(
    ['models-by-ids', selectedIds],
    () => modelService.getModelsByIds(selectedIds),
    { enabled: selectedIds.length > 0 },
  );

  const channelOptions = useMemo(() => {
    const toOpt = (p: { provider: string; name?: string; type: string; count: number }) => ({
      value: p.provider,
      label: p.name || p.provider,
      secondary: p.name && p.name !== p.provider ? p.provider : undefined,
      count: p.count,
      group: p.type === 'official' ? '官方' : '第三方',
    });
    const official = providerOptions.filter((p) => p.type === 'official').map(toOpt);
    const thirdParty = providerOptions.filter((p) => p.type === 'third-party').map(toOpt);
    return [...official, ...thirdParty];
  }, [providerOptions]);

  const familySelectOptions = useMemo(
    () => familyOptions.map((f) => ({ value: f.id, label: f.name })),
    [familyOptions],
  );

  const pageSize = 20;
  const { data: searchResult, isFetching } = useQuery(
    ['model-search', familyFilter, providerFilter, debouncedSearch, page],
    () =>
      modelService.searchModels({
        keyword: debouncedSearch || undefined,
        family: familyFilter === 'all' ? undefined : familyFilter,
        provider: providerFilter === 'all' ? undefined : providerFilter,
        page,
        pageSize,
      }),
    { keepPreviousData: true },
  );

  const candidates = searchResult?.items || [];
  const total = searchResult?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">支持的模型</h3>
        <span className="text-xs text-muted-foreground">{selectedIds.length} 个</span>
      </div>

      {/* 已选模型 */}
      {selectedModels.length === 0 ? (
        <p className="text-xs text-muted-foreground">尚未添加模型，请从下方模型库搜索选择</p>
      ) : (
        <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {selectedModels.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{m.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  <span className="font-mono">{m.id}</span>
                  <span className="mx-1">·</span>
                  <span>{m.provider}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChange(selectedIds.filter((id) => id !== m.id))}
                className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                title="移除"
                aria-label={`移除 ${m.name}`}
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 从模型库搜索添加 */}
      <div className="space-y-2">
        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="搜索模型名 / ID / 外部提供商 / 系列"
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <SearchableSelect
            options={familySelectOptions}
            value={familyFilter}
            onChange={(v) => { setFamilyFilter(v); setProviderFilter('all'); setPage(1); }}
            allLabel="全部系列"
            placeholder="模型系列…"
          />
          <SearchableSelect
            options={channelOptions}
            value={providerFilter}
            onChange={(v) => { setProviderFilter(v); setPage(1); }}
            allLabel="全部渠道"
            placeholder="官方/第三方渠道…"
          />
        </div>
        <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {isFetching && candidates.length === 0 && <p className="p-3 text-xs text-muted-foreground">搜索中…</p>}
          {!isFetching && candidates.length === 0 && <p className="p-3 text-xs text-muted-foreground">无匹配模型</p>}
          {candidates.map((m) => {
            const added = selectedIds.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                disabled={added}
                onClick={() => onChange([...selectedIds, m.id])}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">{m.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    <span className="font-mono">{m.id}</span>
                    <span className="mx-1">·</span>
                    <span>{m.provider}</span>
                  </span>
                </span>
                {added ? (
                  <CheckCircleIcon className="h-4 w-4 shrink-0 text-primary" />
                ) : (
                  <PlusIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-border px-3 py-1.5 text-xs text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            上一页
          </button>
          <span className="text-xs text-muted-foreground">
            第 {page} / {totalPages} 页
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-lg border border-border px-3 py-1.5 text-xs text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            下一页
          </button>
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

function ProtocolEndpointsEditor({ value, onChange }: {
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}) {
  const setBaseUrl = (protocol: WireProtocol, baseUrl: string) => {
    onChange({ ...value, [protocol]: baseUrl });
  };
  const setUnsupported = (protocol: WireProtocol, unsupported: boolean) => {
    const next = { ...value };
    if (unsupported) delete next[protocol];
    else next[protocol] = '';
    onChange(next);
  };

  return (
    <div className="space-y-2">
      {WIRE_PROTOCOL_ORDER.map((protocol) => {
        const meta = WIRE_PROTOCOL_META[protocol];
        const unsupported = !(protocol in value);
        return (
          <div key={protocol} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
            <Badge variant={meta.badge}>{meta.short}</Badge>
            <Input
              value={value[protocol] ?? ''}
              disabled={unsupported}
              onChange={(e) => setBaseUrl(protocol, e.target.value)}
              placeholder="https://…"
              className="min-w-0 flex-1 disabled:opacity-50"
            />
            <label className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={unsupported}
                onChange={(e) => setUnsupported(protocol, e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border text-primary"
              />
              不支持
            </label>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================
// 创建渠道弹窗（三步向导：选择来源 → 渠道编辑 → 模型定义）
// ============================================================

/** 创建向导初始端点：3 个 wire 协议默认展开为空 URL（可填写，未勾选不支持）。 */
function emptyEndpoints(): Record<string, string> {
  return {
    'anthropic-messages': '',
    'openai-responses': '',
    'chat-completions': '',
  };
}

/** 预设「协议 → baseUrl」映射（供创建向导预填协议编辑器）。 */
function presetEndpointsMap(preset: OfficialPreset): Record<string, string> {
  const map: Record<string, string> = {};
  for (const e of presetWireEndpoints(preset)) {
    map[e.protocol] = e.baseUrl;
  }
  return map;
}

const ProviderCreateModal: React.FC<{
  presets: OfficialPreset[];
  showToast: (type: 'success' | 'error', message: string) => void;
  onClose: () => void;
  onCreated: () => void;
}> = ({ presets, showToast, onClose, onCreated }) => {
  const [step, setStep] = useState<'source' | 'edit' | 'models'>('source');
  const [presetKey, setPresetKey] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [endpoints, setEndpoints] = useState<Record<string, string>>(() => emptyEndpoints());
  const [apiKey, setApiKey] = useState('');
  const [supportedModels, setSupportedModels] = useState<string[]>([]);
  const [formError, setFormError] = useState('');

  const createFromPresetMutation = useMutation(providerService.createFromPreset, {
    onSuccess: () => {
      showToast('success', '渠道创建成功');
      onCreated();
    },
    onError: (error) => {
      showToast('error', errorMessage(error, '创建失败，请稍后重试'));
    },
  });
  const createManualMutation = useMutation(providerService.create, {
    onSuccess: () => {
      showToast('success', '渠道创建成功');
      onCreated();
    },
    onError: (error) => {
      showToast('error', errorMessage(error, '创建失败，请稍后重试'));
    },
  });

  const chooseCustom = () => {
    setPresetKey(null);
    setName('');
    setEndpoints(emptyEndpoints());
    setSupportedModels([]);
    setFormError('');
    setStep('edit');
  };

  const choosePreset = (preset: OfficialPreset) => {
    setPresetKey(preset.key);
    setName(preset.label);
    setEndpoints(presetEndpointsMap(preset));
    setSupportedModels(preset.models.map((m) => m.id));
    setFormError('');
    setStep('edit');
  };

  const goModels = () => {
    setFormError('');
    if (!name.trim()) {
      setFormError('请填写渠道名称');
      return;
    }
    if (!apiKey.trim()) {
      setFormError('请填写 API Key');
      return;
    }
    setStep('models');
  };

  const handleSubmit = () => {
    setFormError('');
    if (!name.trim()) {
      setFormError('请填写渠道名称');
      return;
    }
    if (!apiKey.trim()) {
      setFormError('请填写 API Key');
      return;
    }

    const entries = Object.entries(endpoints).filter(([, baseUrl]) => String(baseUrl).trim() !== '');
    const endpointMap: Record<string, { baseUrl: string }> = {};
    for (const [protocol, baseUrl] of entries) endpointMap[protocol] = { baseUrl: String(baseUrl).trim() };

    if (presetKey) {
      createFromPresetMutation.mutate({
        presetKey,
        apiKey: apiKey.trim(),
        name: name.trim(),
        endpoints: endpointMap,
        supportedModels,
      });
    } else {
      if (entries.length === 0) {
        setFormError('请至少配置一个协议端点');
        return;
      }
      const dto = toEndpointsDto(endpoints);
      createManualMutation.mutate({ name: name.trim(), ...dto, apiKey: apiKey.trim(), supportedModels });
    }
  };

  const isLoading = createFromPresetMutation.isLoading || createManualMutation.isLoading;

  const STEP_LABELS = ['选择来源', '渠道编辑', '模型定义'];
  const stepIndex = step === 'source' ? 0 : step === 'edit' ? 1 : 2;

  return (
    <Dialog as="div" className="relative z-50" open={true} onClose={onClose}>
      <div className="fixed inset-0 bg-black/50" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-xl">
          <Dialog.Title className="text-lg font-semibold text-foreground">添加渠道</Dialog.Title>

          {/* 步骤指示 */}
          <div className="mt-4 mb-5 flex items-center gap-2 text-xs text-muted-foreground">
            {STEP_LABELS.map((label, i) => (
              <Fragment key={label}>
                <span className={`flex items-center gap-1.5 ${i === stepIndex ? 'font-medium text-foreground' : ''}`}>
                  <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${i === stepIndex ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                    {i + 1}
                  </span>
                  {label}
                </span>
                {i < STEP_LABELS.length - 1 && <ChevronRightIcon className="h-3.5 w-3.5" />}
              </Fragment>
            ))}
          </div>

          {step === 'source' && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">选择渠道来源，官方预设会自动预填名称与端点（均可编辑）。</p>

              {/* 自定义渠道（置顶） */}
              <button
                type="button"
                onClick={chooseCustom}
                className="flex w-full items-center justify-between rounded-lg border border-border p-3 text-left transition-colors hover:border-primary/40"
              >
                <div>
                  <span className="text-sm font-medium text-foreground">自定义渠道</span>
                  <p className="mt-0.5 text-xs text-muted-foreground">手动填写名称、协议端点与模型</p>
                </div>
                <ChevronRightIcon className="h-4 w-4 text-muted-foreground" />
              </button>

              {/* 官方预设列表 */}
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <SparklesIcon className="h-3.5 w-3.5" />
                  官方预设
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {presets.map((preset) => (
                    <button
                      type="button"
                      key={preset.key}
                      onClick={() => choosePreset(preset)}
                      className="rounded-lg border border-border p-3 text-left transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-foreground">{preset.label}</span>
                        <ChevronRightIcon className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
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
            </div>
          )}

          {step === 'edit' && (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">
                  渠道名称 <span className="text-destructive">*</span>
                </label>
                <Input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如: 我的 OpenAI 代理"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">协议 Endpoints</label>
                <ProtocolEndpointsEditor value={endpoints} onChange={setEndpoints} />
                <p className="mt-1 text-xs text-muted-foreground">默认展开 3 个协议，填写支持的 URL，勾选「不支持」表示该协议不可用</p>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-foreground">
                  API Key <span className="text-destructive">*</span>
                </label>
                <Input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-..."
                />
                <p className="mt-1 text-xs text-muted-foreground">API Key 将加密存储，仅保留脱敏提示</p>
              </div>
            </div>
          )}

          {step === 'models' && (
            <ModelMultiSelect selectedIds={supportedModels} onChange={setSupportedModels} />
          )}

          {formError && <p className="mt-3 text-sm text-destructive">{formError}</p>}

          <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-4">
            <div>
              {step !== 'source' && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => { setFormError(''); setStep(step === 'edit' ? 'source' : 'edit'); }}
                >
                  上一步
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>取消</Button>
              {step === 'edit' && (
                <Button type="button" variant="primary" onClick={goModels}>下一步</Button>
              )}
              {step === 'models' && (
                <Button type="button" variant="primary" onClick={handleSubmit} loading={isLoading}>创建渠道</Button>
              )}
            </div>
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
};

// ============================================================
// 编辑渠道抽屉（右侧抽屉，含测试，删除/启停由列表承载）
// ============================================================
const ProviderEditDrawer: React.FC<{
  provider: Provider;
  showToast: (type: 'success' | 'error', message: string) => void;
  onClose: () => void;
  onSaved: () => void;
  onUnbound: () => void;
  onRequestDelete: () => void;
}> = ({ provider, showToast, onClose, onSaved, onUnbound, onRequestDelete }) => {
  const [name, setName] = useState(provider.name);
  const [endpoints, setEndpoints] = useState<Record<string, string>>(() => endpointsValueOf(provider));
  const [apiKey, setApiKey] = useState('');
  const [supportedModels, setSupportedModels] = useState<string[]>(provider.supportedModels || []);
  const [activeTab, setActiveTab] = useState<'basic' | 'models'>('basic');
  const [testModelId, setTestModelId] = useState(provider.supportedModels[0] || '');
  const [testResult, setTestResult] = useState<TestProviderResult | null>(null);
  const [formError, setFormError] = useState('');
  const [unbindOpen, setUnbindOpen] = useState(false);
  const [isPresetBound, setIsPresetBound] = useState(Boolean(provider.presetKey));

  // 解析已选模型名称（用于连通性测试下拉回显）
  const { data: testModels = [] } = useQuery(
    ['models-by-ids', supportedModels],
    () => modelService.getModelsByIds(supportedModels),
    { enabled: supportedModels.length > 0 },
  );

  const updateMutation = useMutation(
    (dto: { name: string; type: ProviderType; baseUrl: string; apiKey?: string; supportedModels: string[] }) =>
      providerService.update(provider.id, dto),
    {
      onSuccess: () => {
        showToast('success', '渠道已保存');
        onSaved();
      },
      onError: (error) => {
        showToast('error', errorMessage(error, '保存失败，请稍后重试'));
      },
    },
  );

  const testMutation = useMutation(
    () => providerService.test(provider.id, { modelId: testModelId || undefined }),
    {
      onSuccess: (data) => setTestResult(data),
      onError: (error) => {
        setTestResult({
          success: false,
          message: errorMessage(error, '测试失败'),
        });
      },
    },
  );

  const resolveModelsMutation = useMutation(
    () => providerService.resolveModels(provider.id),
    {
      onSuccess: (data) => {
        setSupportedModels(data.supportedModels || []);
        showToast('success', `已同步 ${data.modelCount} 个当前模型`);
      },
      onError: (error) => {
        showToast('error', errorMessage(error, '同步模型失败，请稍后重试'));
      },
    },
  );

  const unbindMutation = useMutation(
    () => providerService.unbindPreset(provider.id),
    {
      onSuccess: () => {
        setUnbindOpen(false);
        setIsPresetBound(false);
        showToast('success', '已解绑官方预设');
        onUnbound();
      },
      onError: (error) => {
        showToast('error', errorMessage(error, '解绑失败，请稍后重试'));
      },
    },
  );

  const handleSave = () => {
    setFormError('');
    if (!name.trim()) {
      setFormError('请填写渠道名称');
      return;
    }
    const dto = toEndpointsDto(endpoints);
    if (!dto.baseUrl) {
      setFormError('请至少配置一个协议端点');
      return;
    }
    updateMutation.mutate({
      name: name.trim(),
      ...dto,
      supportedModels,
      ...(apiKey ? { apiKey: apiKey.trim() } : {}),
    });
  };

  return (
    <>
    <Sheet
      open
      onClose={onClose}
      title="编辑渠道"
      width="max-w-xl"
      footer={
        <div className="flex items-center justify-between gap-2">
          <Button variant="danger" onClick={onRequestDelete}>删除</Button>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>取消</Button>
            <Button variant="primary" onClick={handleSave} loading={updateMutation.isLoading}>保存</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-muted-foreground">{provider.name}</p>

        {/* Tab 切换 */}
        <div className="flex border-b border-border">
          <button
            type="button"
            onClick={() => setActiveTab('basic')}
            className={`-mb-px flex-1 border-b-2 py-3 text-sm font-medium ${
              activeTab === 'basic'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            基础信息
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('models')}
            className={`-mb-px flex-1 border-b-2 py-3 text-sm font-medium ${
              activeTab === 'models'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            支持模型
          </button>
        </div>

        {activeTab === 'basic' && (
          <section className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                渠道名称 <span className="text-destructive">*</span>
              </label>
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">协议 Endpoints</label>
              <ProtocolEndpointsEditor value={endpoints} onChange={setEndpoints} />
              <p className="mt-1 text-xs text-muted-foreground">默认展开 3 个协议，填写支持的 URL，勾选「不支持」表示该协议不可用</p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">API Key</label>
              <Input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="留空表示不修改"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                当前 Key：{provider.apiKeyHint}（留空表示不修改）
              </p>
            </div>
          </section>
        )}

        {activeTab === 'models' && (
          <div className="space-y-6">
            {isPresetBound && (
              <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
                <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
                  官方渠道模型跟随 models.dev 最新变化，可一键同步当前「非废弃」模型。
                </p>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => setUnbindOpen(true)}
                  >
                    解绑官方
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => resolveModelsMutation.mutate()}
                    loading={resolveModelsMutation.isLoading}
                  >
                    {!resolveModelsMutation.isLoading && <ArrowPathIcon className="h-4 w-4" />}
                    同步最新模型
                  </Button>
                </div>
              </div>
            )}
            <ModelMultiSelect
              selectedIds={supportedModels}
              onChange={setSupportedModels}
            />

            {/* 连通性测试 */}
            <section className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">连通性测试</h3>
                {testResult && (
                  <span className={`text-xs font-medium ${testResult.success ? 'text-success' : 'text-destructive'}`}>
                    {testResult.success ? '通过' : '失败'}
                  </span>
                )}
              </div>

              {supportedModels.length === 0 ? (
                <p className="text-xs text-muted-foreground">请先在上方「支持的模型」中添加至少一个模型</p>
              ) : (
                <>
                  <div className="flex gap-2">
                    <Select
                      value={testModelId}
                      onChange={(e) => setTestModelId(e.target.value)}
                      className="min-w-0 flex-1"
                    >
                      {supportedModels.map((id) => {
                        const m = testModels.find((x) => x.id === id);
                        return (
                          <option key={id} value={id}>
                            {m ? `${m.name} · ${m.provider}` : id}
                          </option>
                        );
                      })}
                    </Select>
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => {
                        setTestResult(null);
                        testMutation.mutate();
                      }}
                      loading={testMutation.isLoading}
                    >
                      {!testMutation.isLoading && <PlayCircleIcon className="h-4 w-4" />}
                      测试
                    </Button>
                  </div>

                  {testResult && (
                    <div
                      className={`rounded-md p-3 text-sm ${
                        testResult.success
                          ? 'border border-success/30 bg-success/10 text-success'
                          : 'border border-destructive/30 bg-destructive/10 text-destructive'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-medium">
                        {testResult.success ? (
                          <CheckCircleIcon className="h-4 w-4" />
                        ) : (
                          <XCircleIcon className="h-4 w-4" />
                        )}
                        {testResult.success ? '连接成功' : '连接失败'}
                        {testResult.latencyMs != null && (
                          <span className="text-xs font-normal text-muted-foreground">{testResult.latencyMs}ms</span>
                        )}
                        {testResult.tokens != null && (
                          <span className="text-xs font-normal text-muted-foreground">· {testResult.tokens} tokens</span>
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

        {formError && <p className="text-sm text-destructive">{formError}</p>}
      </div>
    </Sheet>
    <ConfirmDialog
      open={unbindOpen}
      onClose={() => setUnbindOpen(false)}
      onConfirm={() => unbindMutation.mutate()}
      title="解绑官方预设"
      description={`解绑后「${provider.name}」将转为自定义渠道，保留当前已绑定模型，但不再随官方渠道同步。`}
      confirmText="解绑"
      variant="danger"
      loading={unbindMutation.isLoading}
    />
    </>
  );
};

export default Providers;
