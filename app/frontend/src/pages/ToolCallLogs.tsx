import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from 'react-query';
import { ArrowPathIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import {
  toolService,
  ToolExecutionPageQuery,
  ToolExecutionPageItem,
} from '../services/toolService';
import { agentService } from '../services/agentService';
import { Input, Select, Button, Badge, BadgeVariant } from '../components/ui';
import { SearchableSelect, SearchableOption } from '../components/ui/SearchableSelect';
import { getToolKey } from '../components/agents/tool-utils';
import { queryKeys } from '../lib/queryKeys';

const DEFAULT_PAGE_SIZE = 20;

const EMPTY_FILTERS: ToolExecutionPageQuery = {
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  status: '',
  sort: 'timestamp:desc',
};

const STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  pending: { label: '待执行', variant: 'warning' },
  executing: { label: '执行中', variant: 'info' },
  completed: { label: '已完成', variant: 'success' },
  failed: { label: '失败', variant: 'error' },
};

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'pending', label: '待执行' },
  { value: 'executing', label: '执行中' },
  { value: 'completed', label: '已完成' },
  { value: 'failed', label: '失败' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

const formatClockTime = (iso: string | Date): { time: string; date: string } => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { time: '—', date: '' };
  return {
    time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`,
    date: `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`,
  };
};

const summarizeValue = (value: unknown, maxLength = 80): string => {
  if (value === null || value === undefined) return '—';
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  if (!raw) return '—';
  return raw.length > maxLength ? `${raw.slice(0, maxLength)}…` : raw;
};

type Draft = { from: string; to: string };

const EMPTY_DRAFT: Draft = { from: '', to: '' };

const ToolCallLogs: React.FC = () => {
  const [filters, setFilters] = useState<ToolExecutionPageQuery>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: agents = [] } = useQuery(queryKeys.agents.all, () =>
    agentService.getAgents(),
  );
  const { data: tools = [] } = useQuery(queryKeys.tools.registry, () =>
    toolService.getToolRegistry(),
  );

  const agentOptions: SearchableOption[] = agents.map((a) => ({
    value: a.id,
    label: a.name || a.id,
    secondary: a.id,
  }));
  const toolOptions: SearchableOption[] = tools.map((t) => {
    const key = getToolKey(t);
    return { value: key, label: t.name || key, secondary: key };
  });

  const applyDraft = (prev: ToolExecutionPageQuery): ToolExecutionPageQuery => ({
    ...prev,
    from: draft.from || undefined,
    to: draft.to || undefined,
    page: 1,
  });

  // 时间输入 300ms 防抖自动查询
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setFilters((prev) => applyDraft(prev));
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const query: ToolExecutionPageQuery = { ...filters };
  const { data, isLoading, isFetching, refetch, error } = useQuery(
    queryKeys.logs.toolExecutions(query),
    () => toolService.getToolExecutionsPage(query),
    { keepPreviousData: true },
  );

  const items = data?.items || [];

  const updateFilter = (patch: Partial<ToolExecutionPageQuery>) => {
    setFilters((prev) => ({ ...prev, ...patch, page: 1 }));
  };

  const onReset = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setDraft(EMPTY_DRAFT);
    setFilters(EMPTY_FILTERS);
  };

  const onPageChange = (nextPage: number) => {
    setFilters((prev) => ({ ...prev, page: nextPage }));
  };

  const renderStatus = (item: ToolExecutionPageItem) => {
    const meta = STATUS_META[item.status] || { label: item.status, variant: 'neutral' as BadgeVariant };
    return <Badge variant={meta.variant}>{meta.label}</Badge>;
  };

  const axiosError = error as {
    response?: { status?: number; data?: { message?: string } };
    message?: string;
  } | null;
  const isForbidden = axiosError?.response?.status === 403;
  const errorMessage = axiosError?.response?.data?.message || axiosError?.message || '日志查询失败，请稍后重试。';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold">工具调用日志</h1>
          <p className="text-sm text-muted-foreground">全局检索 Agent 工具调用记录（工具 / Agent / 状态 / 时间）</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => refetch()}>
          <ArrowPathIcon className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">状态</span>
            <Select
              className="w-full"
              value={filters.status || ''}
              onChange={(e) => updateFilter({ status: e.target.value || undefined })}
            >
              <option value="">全部状态</option>
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Agent</span>
            <SearchableSelect
              options={agentOptions}
              value={filters.agentId || 'all'}
              onChange={(v) => updateFilter({ agentId: v === 'all' ? undefined : v })}
              placeholder="搜索 Agent 名称 / ID"
              allLabel="全部 Agent"
              className="w-full"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">工具</span>
            <SearchableSelect
              options={toolOptions}
              value={filters.toolId || 'all'}
              onChange={(v) => updateFilter({ toolId: v === 'all' ? undefined : v })}
              placeholder="搜索工具名称 / ID"
              allLabel="全部工具"
              className="w-full"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">排序</span>
            <Select
              className="w-full"
              value={filters.sort || 'timestamp:desc'}
              onChange={(e) => updateFilter({ sort: e.target.value })}
            >
              <option value="timestamp:desc">时间 新→旧</option>
              <option value="timestamp:asc">时间 旧→新</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">开始时间</span>
            <Input
              type="datetime-local"
              value={draft.from}
              onChange={(e) => setDraft((prev) => ({ ...prev, from: e.target.value }))}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">结束时间</span>
            <Input
              type="datetime-local"
              value={draft.to}
              onChange={(e) => setDraft((prev) => ({ ...prev, to: e.target.value }))}
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="primary" size="sm" onClick={() => setFilters((prev) => applyDraft(prev))}>
            <MagnifyingGlassIcon className="h-4 w-4" />
            搜索
          </Button>
          <Button variant="ghost" size="sm" onClick={onReset}>
            重置
          </Button>
          <span className="text-sm text-muted-foreground">
            当前共 {data?.total || 0} 条，第 {data?.page || 1}/{Math.max(1, data?.totalPages || 1)} 页
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {isLoading ? (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">加载中…</div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-3 p-10">
            <p className="text-sm text-destructive">
              {isForbidden ? '无权限访问工具调用日志，请联系管理员。' : errorMessage}
            </p>
            <Button variant="secondary" size="sm" onClick={() => refetch()}>
              重试
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
            <p>暂无工具调用日志</p>
            <p className="text-xs">请调整时间范围或筛选条件后重试</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">时间</th>
                  <th className="px-4 py-3 font-medium">工具</th>
                  <th className="px-4 py-3 font-medium">Agent</th>
                  <th className="px-4 py-3 font-medium">状态</th>
                  <th className="px-4 py-3 font-medium">参数摘要</th>
                  <th className="px-4 py-3 font-medium">结果摘要</th>
                  <th className="px-4 py-3 font-medium">耗时</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const clock = formatClockTime(item.timestamp);
                  return (
                    <tr key={item.id} className="border-b align-top last:border-0">
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="text-foreground">{clock.time}</div>
                        <div className="text-xs text-muted-foreground">{clock.date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{item.toolName || item.toolId}</div>
                        {item.toolName && (
                          <div className="font-mono text-xs text-muted-foreground">{item.toolId}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-foreground">{item.agentName || item.agentId}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.taskId ? '任务触发' : '手动触发'}
                        </div>
                      </td>
                      <td className="px-4 py-3">{renderStatus(item)}</td>
                      <td className="max-w-[16rem] px-4 py-3 text-muted-foreground" title={summarizeValue(item.parameters, 400)}>
                        {summarizeValue(item.parameters)}
                      </td>
                      <td className="max-w-[16rem] px-4 py-3 text-muted-foreground" title={item.error || summarizeValue(item.result, 400)}>
                        {item.error ? (
                          <span className="text-destructive">{summarizeValue(item.error)}</span>
                        ) : (
                          summarizeValue(item.result)
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-foreground">
                        {item.executionTime !== undefined ? `${item.executionTime} ms` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">共 {data?.total || 0} 条</span>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={(filters.page || 1) <= 1}
            onClick={() => onPageChange(Math.max(1, (filters.page || 1) - 1))}
          >
            上一页
          </Button>
          <span className="text-sm text-muted-foreground">
            {data?.page || 1} / {Math.max(1, data?.totalPages || 1)}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={!!data && (filters.page || 1) >= (data.totalPages || 1)}
            onClick={() => onPageChange((filters.page || 1) + 1)}
          >
            下一页
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ToolCallLogs;
