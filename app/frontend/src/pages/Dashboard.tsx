import React, { useMemo, useState } from 'react';
import { useQuery } from 'react-query';
import { agentService } from '../services/agentService';
import projectService from '../services/projectService';
import {
  dashboardService,
  DashboardBotRow,
  DashboardPeriodMetrics,
} from '../services/dashboardService';
import {
  CommandLineIcon,
  FolderIcon,
  BoltIcon,
  ArrowDownIcon,
  ArrowUpIcon,
} from '@heroicons/react/24/outline';
import { Select } from '../components/ui/Select';

type SortKey = 'month.tasks' | 'month.tokens' | 'week.tasks' | 'week.tokens' | 'today.tasks' | 'today.tokens';

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'month.tasks', label: '本月任务数' },
  { value: 'month.tokens', label: '本月 Token' },
  { value: 'week.tasks', label: '本周任务数' },
  { value: 'week.tokens', label: '本周 Token' },
  { value: 'today.tasks', label: '今日任务数' },
  { value: 'today.tokens', label: '今日 Token' },
];

function formatNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(Math.round(Number(value || 0)));
}

function formatTokens(value: number): string {
  const v = Number(value || 0);
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Math.round(v));
}

function sortValue(row: DashboardBotRow, key: SortKey): number {
  const [period, metric] = key.split('.') as ['today' | 'week' | 'month', 'tasks' | 'tokens'];
  return Number(row[period][metric] || 0);
}

const StatCard: React.FC<{
  title: string;
  value: number;
  loading?: boolean;
  icon: React.ComponentType<any>;
  color: string;
}> = ({ title, value, loading, icon: Icon, color }) => (
  <div className="rounded-lg border border-gray-200 bg-white p-4">
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-50">
        <Icon className={`h-5 w-5 ${color}`} aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-gray-500">{title}</p>
        <p className="mt-0.5 text-xl font-semibold text-gray-900">
          {loading ? '…' : formatNumber(value)}
        </p>
      </div>
    </div>
  </div>
);

const PeriodCard: React.FC<{ label: string; metrics: DashboardPeriodMetrics; loading?: boolean }> = ({
  label,
  metrics,
  loading,
}) => (
  <div className="rounded-lg border border-gray-200 bg-white p-4">
    <p className="text-sm font-medium text-gray-700">{label}</p>
    <dl className="mt-3 space-y-2">
      <div className="flex items-center justify-between">
        <dt className="text-sm text-gray-500">执行任务数</dt>
        <dd className="text-base font-semibold text-gray-900">{loading ? '…' : formatNumber(metrics.tasks)}</dd>
      </div>
      <div className="flex items-center justify-between">
        <dt className="text-sm text-gray-500">Token 消耗</dt>
        <dd className="text-base font-semibold text-gray-900">{loading ? '…' : formatTokens(metrics.tokens)}</dd>
      </div>
    </dl>
  </div>
);

const Dashboard: React.FC = () => {
  const [sortKey, setSortKey] = useState<SortKey>('month.tasks');
  const [ascending, setAscending] = useState(false);

  const { data: agents = [] } = useQuery('dashboard-agents', () => agentService.getAgents(), {
    retry: false,
  });
  const { data: projects = [] } = useQuery('dashboard-projects', () => projectService.getProjects(), {
    retry: false,
  });
  const {
    data: overview,
    isLoading: loadingOverview,
    isError: overviewError,
    refetch,
  } = useQuery('dashboard-overview', dashboardService.getOverview, { retry: false });

  const botCount = useMemo(() => agents.filter((a) => a.isActive).length, [agents]);
  const projectCount = useMemo(() => projects.filter((p) => p.isActive).length, [projects]);

  const byBot = useMemo(() => {
    const rows = overview?.byBot || [];
    const sorted = [...rows].sort((a, b) => sortValue(b, sortKey) - sortValue(a, sortKey));
    return ascending ? sorted.reverse() : sorted;
  }, [overview, sortKey, ascending]);

  const toggleDirection = () => setAscending((v) => !v);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">仪表盘</h1>
        <p className="mt-1 text-sm text-gray-500">ytpo.ai 平台概览</p>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title="Bot 数"
          value={botCount}
          loading={false}
          icon={CommandLineIcon}
          color="text-gray-600"
        />
        <StatCard
          title="项目数"
          value={projectCount}
          loading={false}
          icon={FolderIcon}
          color="text-blue-600"
        />
        <StatCard
          title="当前执行中任务数"
          value={overview?.counts.runningTasks ?? 0}
          loading={loadingOverview}
          icon={BoltIcon}
          color="text-amber-600"
        />
      </div>

      {/* 今日/本周/本月 总览 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <PeriodCard label="今日" metrics={overview?.totals.today ?? { tasks: 0, tokens: 0 }} loading={loadingOverview} />
        <PeriodCard label="本周" metrics={overview?.totals.week ?? { tasks: 0, tokens: 0 }} loading={loadingOverview} />
        <PeriodCard label="本月" metrics={overview?.totals.month ?? { tasks: 0, tokens: 0 }} loading={loadingOverview} />
      </div>

      {/* 分 bot 排行 */}
      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-gray-900">分 Bot 执行统计</p>
            <p className="mt-0.5 text-xs text-gray-500">今日 / 本周 / 本月执行任务数 + token 消耗</p>
          </div>
          <div className="flex items-center gap-2">
            <Select
              className="w-40"
              value={sortKey}
              onChange={(e) => {
                setSortKey(e.target.value as SortKey);
                setAscending(false);
              }}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
            <button
              type="button"
              onClick={toggleDirection}
              className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
              title={ascending ? '升序' : '降序'}
            >
              {ascending ? (
                <ArrowUpIcon className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ArrowDownIcon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {ascending ? '升序' : '降序'}
            </button>
          </div>
        </div>

        {loadingOverview ? (
          <div className="px-4 py-10 text-center text-sm text-gray-500">加载中…</div>
        ) : overviewError ? (
          <div className="px-4 py-10 text-center text-sm text-gray-500">
            <p>数据加载失败</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-2 text-blue-600 hover:underline"
            >
              重试
            </button>
          </div>
        ) : byBot.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-gray-500">暂无执行数据</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Bot</th>
                  <th className="px-4 py-3 text-right font-medium">今日 · 任务 / Token</th>
                  <th className="px-4 py-3 text-right font-medium">本周 · 任务 / Token</th>
                  <th className="px-4 py-3 text-right font-medium">本月 · 任务 / Token</th>
                </tr>
              </thead>
              <tbody>
                {byBot.map((bot) => (
                  <tr key={bot.botId} className="border-b align-top last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{bot.botName}</div>
                      <div className="text-xs text-muted-foreground">{bot.botId}</div>
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">
                      <div>{formatNumber(bot.today.tasks)}</div>
                      <div className="text-xs text-muted-foreground">{formatTokens(bot.today.tokens)}</div>
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">
                      <div>{formatNumber(bot.week.tasks)}</div>
                      <div className="text-xs text-muted-foreground">{formatTokens(bot.week.tokens)}</div>
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">
                      <div>{formatNumber(bot.month.tasks)}</div>
                      <div className="text-xs text-muted-foreground">{formatTokens(bot.month.tokens)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
