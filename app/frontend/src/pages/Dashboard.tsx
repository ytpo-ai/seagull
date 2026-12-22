import React, { useMemo, useState } from 'react';
import { useQuery } from 'react-query';
import { queryKeys } from '../lib/queryKeys';
import { agentService } from '../services/agentService';
import projectService from '../services/projectService';
import {
  dashboardService,
  DashboardTotalsMetrics,
  DashboardCheckin,
} from '../services/dashboardService';
import {
  CommandLineIcon,
  FolderIcon,
  BoltIcon,
} from '@heroicons/react/24/outline';

type Period = 'month' | 'week' | 'today';

const PERIODS: { value: Period; label: string }[] = [
  { value: 'month', label: '本月' },
  { value: 'week', label: '本周' },
  { value: 'today', label: '今日' },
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

function formatCheckinTime(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('zh-CN', { hour12: false });
}

const StatCard: React.FC<{
  title: string;
  value: number | string;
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
          {loading ? '…' : (typeof value === 'number' ? formatNumber(value) : value)}
        </p>
      </div>
    </div>
  </div>
);

const PeriodCard: React.FC<{ label: string; metrics: DashboardTotalsMetrics; loading?: boolean }> = ({
  label,
  metrics,
  loading,
}) => (
  <div className="rounded-lg border border-gray-200 bg-white p-4">
    <p className="text-sm font-medium text-gray-700">{label}</p>
    <dl className="mt-3 space-y-2">
      <div className="flex items-center justify-between">
        <dt className="text-sm text-gray-500">执行任务数</dt>
        <dd className="text-base font-semibold text-gray-900">
          {loading ? '…' : (
            <>
              {formatNumber(metrics.accepted)}
              <span className="mx-1 text-green-600">✓</span>
              <span className="text-gray-400">/</span>
              <span className="ml-1">{formatNumber(metrics.assigned)}</span>
            </>
          )}
        </dd>
      </div>
      <div className="flex items-center justify-between">
        <dt className="text-sm text-gray-500">Token 消耗</dt>
        <dd className="text-base font-semibold text-gray-900">{loading ? '…' : formatTokens(metrics.tokens)}</dd>
      </div>
    </dl>
  </div>
);

interface RankItem {
  botName: string;
  value: number;
}

const LeaderboardCard: React.FC<{
  title: string;
  data: RankItem[];
  color: string;
  format: (value: number) => string;
}> = ({ title, data, color, format }) => {
  const max = data[0]?.value || 0;
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-sm font-semibold text-gray-900">{title}</p>
      {data.length === 0 ? (
        <div className="flex h-40 items-center justify-center text-sm text-gray-500">暂无数据</div>
      ) : (
        <ul className="mt-4 space-y-3">
          {data.map((item, index) => {
            const pct = max > 0 ? Math.max(2, (item.value / max) * 100) : 0;
            return (
              <li key={item.botName} className="flex items-center gap-3">
                <span className="w-6 shrink-0 text-right text-xs text-gray-400">{index + 1}</span>
                <span
                  className="w-28 shrink-0 truncate text-sm text-gray-700"
                  title={item.botName}
                >
                  {item.botName}
                </span>
                <div className="h-5 flex-1 overflow-hidden rounded bg-gray-100">
                  <div
                    className="h-full rounded transition-all"
                    style={{ width: `${pct}%`, backgroundColor: color }}
                  />
                </div>
                <span className="w-20 shrink-0 text-right text-sm font-medium text-gray-900">
                  {format(item.value)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const Dashboard: React.FC = () => {
  const [period, setPeriod] = useState<Period>('month');

  const { data: agents = [] } = useQuery(queryKeys.dashboard.agents, () => agentService.getAgents(), {
    retry: false,
  });
  const { data: projects = [] } = useQuery(queryKeys.dashboard.projects, () => projectService.getProjects(), {
    retry: false,
  });
  const {
    data: overview,
    isLoading: loadingOverview,
    isError: overviewError,
    refetch,
  } = useQuery(queryKeys.dashboard.overview, dashboardService.getOverview, { retry: false });

  const {
    data: checkins = [],
    isLoading: loadingCheckins,
    isError: checkinsError,
    refetch: refetchCheckins,
  } = useQuery(queryKeys.dashboard.checkins, dashboardService.getCheckins, { retry: false });

  const botCount = useMemo(() => agents.filter((a) => a.isActive).length, [agents]);
  const projectCount = useMemo(() => projects.filter((p) => p.isActive).length, [projects]);

  const taskRank = useMemo<RankItem[]>(
    () =>
      (overview?.byBot || [])
        .map((bot) => ({ botName: bot.botName, value: Number(bot[period].tasks || 0) }))
        .filter((item) => item.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 10),
    [overview, period],
  );

  const tokenRank = useMemo<RankItem[]>(
    () =>
      (overview?.byBot || [])
        .map((bot) => ({ botName: bot.botName, value: Number(bot[period].tokens || 0) }))
        .filter((item) => item.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 10),
    [overview, period],
  );

  const hasData = taskRank.length > 0 || tokenRank.length > 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">概览</h1>
        <p className="mt-1 text-sm text-gray-500">Seagull 平台概览</p>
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
          title="执行中 + 待验收任务"
          value={`${formatNumber(overview?.counts.executing ?? 0)} + ${formatNumber(overview?.counts.pendingReview ?? 0)}`}
          loading={loadingOverview}
          icon={BoltIcon}
          color="text-amber-600"
        />
      </div>

      {/* 今日/本周/本月 总览 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <PeriodCard label="今日" metrics={overview?.totals.today ?? { tasks: 0, tokens: 0, accepted: 0, assigned: 0 }} loading={loadingOverview} />
        <PeriodCard label="本周" metrics={overview?.totals.week ?? { tasks: 0, tokens: 0, accepted: 0, assigned: 0 }} loading={loadingOverview} />
        <PeriodCard label="本月" metrics={overview?.totals.month ?? { tasks: 0, tokens: 0, accepted: 0, assigned: 0 }} loading={loadingOverview} />
      </div>

      {/* 分 Bot 排行榜 */}
      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-gray-900">分 Bot 排行榜</p>
            <p className="mt-0.5 text-xs text-gray-500">按所选周期统计执行任务数与 token 消耗</p>
          </div>
          <div className="inline-flex rounded-md border border-gray-200 bg-gray-50 p-1">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPeriod(p.value)}
                className={`rounded px-3 py-1.5 text-xs ${
                  period === p.value ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {p.label}
              </button>
            ))}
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
        ) : !hasData ? (
          <div className="px-4 py-10 text-center text-sm text-gray-500">暂无执行数据</div>
        ) : (
          <div className="grid grid-cols-1 gap-4 p-4 xl:grid-cols-2">
            <LeaderboardCard
              title="任务排行榜"
              data={taskRank}
              color="rgb(199 2 139 / 85%)"
              format={formatNumber}
            />
            <LeaderboardCard
              title="Token 排行榜"
              data={tokenRank}
              color="#16a34a"
              format={formatTokens}
            />
          </div>
        )}
      </div>

      {/* Bot 打卡看板 */}
      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-gray-900">Bot 打卡看板</p>
            <p className="mt-0.5 text-xs text-gray-500">展示 bot 名、执行器与打卡时间</p>
          </div>
        </div>

        {loadingCheckins ? (
          <div className="px-4 py-8 text-center text-sm text-gray-500">加载中…</div>
        ) : checkinsError ? (
          <div className="px-4 py-8 text-center text-sm text-gray-500">
            <p>数据加载失败</p>
            <button
              type="button"
              onClick={() => refetchCheckins()}
              className="mt-2 text-blue-600 hover:underline"
            >
              重试
            </button>
          </div>
        ) : checkins.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-gray-500">暂无打卡记录</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-xs text-gray-500">
                  <th className="px-4 py-2.5 font-medium">Bot 名</th>
                  <th className="px-4 py-2.5 font-medium">执行器</th>
                  <th className="px-4 py-2.5 font-medium">打卡时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {checkins.map((c: DashboardCheckin) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 text-gray-900">{c.botName || '—'}</td>
                    <td className="px-4 py-2.5 text-gray-700">{c.executor || '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500">{formatCheckinTime(c.checkedInAt)}</td>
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
