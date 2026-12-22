import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from 'react-query';
import { ArrowPathIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { llmLogService, LlmLogItem, LlmLogQuery } from '../services/llmLogService';
import { employeeService, EmployeeType } from '../services/employeeService';
import { agentService } from '../services/agentService';
import { connectorService, RockInfo } from '../services/connectorService';
import { Input, Select, Button, Badge } from '../components/ui';
import { SearchableSelect, SearchableOption } from '../components/ui/SearchableSelect';
import { queryKeys } from '../lib/queryKeys';

const DEFAULT_PAGE_SIZE = 20;

const wireProtocolLabels: Record<string, string> = {
  'chat-completions': 'Chat',
  'openai-responses': 'Responses',
  'anthropic-messages': 'Anthropic',
};

const EMPTY_FILTERS: LlmLogQuery = {
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  relayed: '',
  success: '',
};

type Draft = { from: string; to: string; model: string; sessionId: string };

const EMPTY_DRAFT: Draft = { from: '', to: '', model: '', sessionId: '' };

const MODEL_PLACEHOLDER = 'seagull-relay';

/** modelKey 形如 `provider-model`（如 deepseek-deepseek-flash）→ `provider/model`；无 provider 前缀时原样返回。 */
const formatModelKey = (key?: string): string => {
  if (!key || key === MODEL_PLACEHOLDER) return '-';
  const idx = key.indexOf('-');
  if (idx <= 0 || idx === key.length - 1) return key;
  return `${key.slice(0, idx)}/${key.slice(idx + 1)}`;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 时间列：拆成「时间在上、日期在下」两行（本地时区）。 */
const formatClockTime = (iso: string): { time: string; date: string } => {
  const d = new Date(iso);
  return {
    time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`,
    date: `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`,
  };
};

const LlmLogs: React.FC = () => {
  const [filters, setFilters] = useState<LlmLogQuery>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [sort, setSort] = useState('timestamp:desc');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 选项数据源：员工 / bot（agent） / Rock（connector client）
  const { data: employees = [] } = useQuery(
    queryKeys.employees.all,
    () => employeeService.getEmployeesByOrganization(),
    { staleTime: 5 * 60 * 1000 },
  );
  const { data: agents = [] } = useQuery(
    queryKeys.agents.all,
    () => agentService.getAgents(),
    { staleTime: 5 * 60 * 1000 },
  );
  const { data: rocks = [] } = useQuery(
    queryKeys.rocks.options,
    async () => {
      const first = await connectorService.listRocks({ page: 1, pageSize: 100 });
      const items: RockInfo[] = [...first.items];
      const totalPages = Math.ceil(first.total / Math.max(1, first.pageSize));
      for (let p = 2; p <= totalPages; p += 1) {
        const res = await connectorService.listRocks({ page: p, pageSize: 100 });
        items.push(...res.items);
      }
      return items;
    },
    { staleTime: 5 * 60 * 1000 },
  );

  const employeeOptions = employees.filter((e) => e.type === EmployeeType.HUMAN);
  const botOptions: SearchableOption[] = agents.map((a) => ({
    value: a.id,
    label: a.name || a.id,
    secondary: a.id,
  }));
  const rockOptions: SearchableOption[] = rocks.map((r) => ({
    value: r.clientId,
    label: r.name || r.clientId,
    secondary: r.clientId,
  }));

  const applyDraft = (prev: LlmLogQuery): LlmLogQuery => ({
    ...prev,
    from: draft.from || undefined,
    to: draft.to || undefined,
    model: draft.model || undefined,
    sessionId: draft.sessionId || undefined,
    page: 1,
  });

  // 文本/时间输入 300ms 防抖自动查询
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

  const query: LlmLogQuery = { ...filters, sort };
  const { data, isLoading, isFetching, refetch, error } = useQuery(
    queryKeys.logs.llm(query),
    () => llmLogService.getLlmLogs(query),
    { keepPreviousData: true },
  );

  const logs = data?.logs || [];

  const updateFilter = (patch: Partial<LlmLogQuery>) => {
    setFilters((prev) => ({ ...prev, ...patch, page: 1 }));
  };

  const onSearch = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setFilters((prev) => applyDraft(prev));
  };

  const onReset = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setDraft(EMPTY_DRAFT);
    setFilters(EMPTY_FILTERS);
    setSort('timestamp:desc');
  };

  const onPageChange = (nextPage: number) => {
    setFilters((prev) => ({ ...prev, page: nextPage }));
  };

  const renderModel = (item: LlmLogItem): string => {
    const key = [item.boundModel, item.mappedModel, item.requestModel].find(
      (m) => typeof m === 'string' && m.length > 0 && m !== MODEL_PLACEHOLDER,
    );
    return formatModelKey(key);
  };

  const renderTokensCost = (item: LlmLogItem) => {
    const t = item.tokens;
    return (
      <div className="space-y-0.5">
        <div className="whitespace-nowrap text-foreground">
          {t ? `${t.input ?? 0}→${t.output ?? 0}` : '-'}
          <span className="ml-1 text-xs text-muted-foreground">tok</span>
        </div>
        <div className="whitespace-nowrap text-xs text-muted-foreground">
          {item.cost !== undefined ? `$${item.cost.toFixed(6)}` : '-'}
        </div>
        <div className="whitespace-nowrap text-xs text-muted-foreground">
          {t && (t.cacheRead !== undefined || t.cacheWrite !== undefined)
            ? `缓存 ${t.cacheRead ?? 0}读/${t.cacheWrite ?? 0}写`
            : '-'}
        </div>
      </div>
    );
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
          <h1 className="text-xl font-semibold">LLM 日志</h1>
          <p className="text-sm text-muted-foreground">全局检索 bot 经 LLM Proxy 的转发记录（直连 / 中转）</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => refetch()}>
          <ArrowPathIcon className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Bot</span>
            <SearchableSelect
              options={botOptions}
              value={filters.agentBotId || 'all'}
              onChange={(v) => updateFilter({ agentBotId: v === 'all' ? undefined : v })}
              placeholder="搜索 Bot 名称 / ID"
              allLabel="全部 Bot"
              className="w-full"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">员工</span>
            <Select
              className="w-full"
              value={filters.employeeId || ''}
              onChange={(e) => updateFilter({ employeeId: e.target.value || undefined })}
            >
              <option value="">全部员工</option>
              {employeeOptions.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name || e.id}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Rock 实例</span>
            <Select
              className="w-full"
              value={filters.connectorClientId || ''}
              onChange={(e) => updateFilter({ connectorClientId: e.target.value || undefined })}
            >
              <option value="">全部 Rock</option>
              {rockOptions.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">模型关键词</span>
            <Input
              type="text"
              value={draft.model}
              onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
              placeholder="requestModel / mappedModel"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">会话 ID</span>
            <Input
              type="text"
              value={draft.sessionId}
              onChange={(e) => setDraft((prev) => ({ ...prev, sessionId: e.target.value }))}
              placeholder="rock / tool session id"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">来源</span>
            <Select
              className="w-full"
              value={filters.relayed || ''}
              onChange={(e) => updateFilter({ relayed: e.target.value as LlmLogQuery['relayed'] })}
            >
              <option value="">全部来源</option>
              <option value="true">仅中转</option>
              <option value="false">仅直连</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">协议</span>
            <Select
              className="w-full"
              value={filters.wireProtocol || ''}
              onChange={(e) => updateFilter({ wireProtocol: e.target.value as LlmLogQuery['wireProtocol'] })}
            >
              <option value="">全部协议</option>
              <option value="chat-completions">Chat</option>
              <option value="openai-responses">Responses</option>
              <option value="anthropic-messages">Anthropic</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">结果</span>
            <Select
              className="w-full"
              value={filters.success || ''}
              onChange={(e) => updateFilter({ success: e.target.value as LlmLogQuery['success'] })}
            >
              <option value="">全部结果</option>
              <option value="true">仅成功</option>
              <option value="false">仅失败</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">排序</span>
            <Select className="w-full" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="timestamp:desc">时间 新→旧</option>
              <option value="timestamp:asc">时间 旧→新</option>
              <option value="durationMs:desc">耗时 高→低</option>
              <option value="durationMs:asc">耗时 低→高</option>
              <option value="tokens:desc">Tokens 多→少</option>
              <option value="tokens:asc">Tokens 少→多</option>
              <option value="cost:desc">成本 高→低</option>
              <option value="cost:asc">成本 低→高</option>
            </Select>
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="primary" size="sm" onClick={onSearch}>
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
              {isForbidden ? '无权限访问 LLM 日志，请联系管理员。' : errorMessage}
            </p>
            <Button variant="secondary" size="sm" onClick={() => refetch()}>
              重试
            </Button>
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
            <p>暂无日志数据</p>
            <p className="text-xs">请调整时间范围或筛选条件后重试</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">时间</th>
                  <th className="px-4 py-3 font-medium">Bot/用户</th>
                  <th className="px-4 py-3 font-medium">模型 + 协议</th>
                  <th className="w-20 whitespace-nowrap px-4 py-3 font-medium">来源</th>
                  <th className="px-4 py-3 font-medium">会话 ID</th>
                  <th className="px-4 py-3 font-medium">状态</th>
                  <th className="px-4 py-3 font-medium">耗时</th>
                  <th className="px-4 py-3 font-medium">Tokens/成本</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((item) => {
                  const clock = formatClockTime(item.timestamp);
                  const hasIdentity = Boolean(item.botName || item.employeeName || item.connectorName);
                  return (
                    <tr key={item.id} className="border-b align-top last:border-0">
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="text-foreground">{clock.time}</div>
                        <div className="text-xs text-muted-foreground">{clock.date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-0.5">
                          {item.botName && <div className="font-medium text-foreground">{item.botName}</div>}
                          {item.employeeName && <div className="text-muted-foreground">{item.employeeName}</div>}
                          {item.connectorName && <div className="text-muted-foreground">{item.connectorName}</div>}
                          {!hasIdentity && <span className="text-muted-foreground">-</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-foreground">{renderModel(item)}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.wireProtocol ? wireProtocolLabels[item.wireProtocol] || item.wireProtocol : '-'}
                        </div>
                      </td>
                      <td className="w-20 whitespace-nowrap px-4 py-3 text-foreground">
                        {item.relayed ? '中转' : '直连'}
                      </td>
                      <td className="px-4 py-3">
                        {item.rockSessionId || item.toolSessionId ? (
                          <div className="space-y-0.5">
                            {item.rockSessionId && (
                              <div className="break-all text-foreground">rock: {item.rockSessionId}</div>
                            )}
                            {item.toolSessionId && (
                              <div className="break-all text-foreground">tool: {item.toolSessionId}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={item.success ? 'success' : 'error'}>{item.success ? '成功' : '失败'}</Badge>
                          {item.status !== undefined && (
                            <span className="text-xs text-muted-foreground">HTTP {item.status}</span>
                          )}
                        </div>
                        {item.error && (
                          <div className="mt-1 max-w-[200px] truncate text-xs text-destructive" title={item.error}>
                            {item.error}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-foreground">
                        {item.durationMs !== undefined ? `${item.durationMs} ms` : '-'}
                      </td>
                      <td className="px-4 py-3">{renderTokensCost(item)}</td>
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

export default LlmLogs;
