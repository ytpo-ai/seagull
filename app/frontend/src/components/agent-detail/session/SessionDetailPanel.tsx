import { useState } from 'react';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import type { UseSessionStateResult } from '../hooks/useSessionState';
import { ConversationView } from './ConversationView';
import { TrajectoryView } from './TrajectoryView';
import { StatsView } from './StatsView';
import { formatCurrency, formatInt, formatPercent } from './format';

export type SessionDetailTab = 'conversation' | 'trajectory' | 'stats';

const TABS: Array<{ key: SessionDetailTab; label: string }> = [
  { key: 'conversation', label: '对话' },
  { key: 'trajectory', label: '轨迹' },
  { key: 'stats', label: '统计' },
];

interface SessionDetailPanelProps {
  state: UseSessionStateResult;
}

/** 共享面板：汇总条 + 三 Tab + 四态，抽屉与独立页复用。 */
export const SessionDetailPanel: React.FC<SessionDetailPanelProps> = ({ state }) => {
  const [activeTab, setActiveTab] = useState<SessionDetailTab>('conversation');

  const sessionDetail = state.sessionDetailQuery.data;
  const { turns, summary, trajectory } = state;

  if (!state.selectedSessionId) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-slate-400">
        <div className="mb-2 text-4xl">💬</div>
        <p className="text-sm">请从列表选择 Session，或输入 Session ID 查询</p>
      </div>
    );
  }

  if (state.sessionDetailQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />
        <span className="ml-3 text-sm text-slate-400">加载中…</span>
      </div>
    );
  }

  if (state.sessionDetailQuery.error) {
    const errStatus = (state.sessionDetailQuery.error as { response?: { status?: number } })?.response?.status;
    const errorMessage =
      errStatus === 403
        ? '你暂无访问该 Session 的权限'
        : errStatus === 404
          ? '未找到该 Session'
          : 'Session 详情加载失败，请稍后重试';
    return (
      <div className="flex flex-col items-center justify-center py-12 text-rose-500">
        <div className="mb-2 text-4xl">⚠️</div>
        <p className="text-sm">{errorMessage}</p>
        <button
          onClick={() => state.sessionDetailQuery.refetch()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50"
        >
          <ArrowPathIcon className="h-3.5 w-3.5" />
          重试
        </button>
      </div>
    );
  }

  if (!turns.length) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-slate-400">
        <div className="mb-2 text-4xl">📭</div>
        <p className="text-sm">该 Session 暂无消息记录</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/60 bg-slate-50/50 px-4 py-3">
        <SummaryPill label="总轮次" value={formatInt(summary.turns)} />
        <SummaryPill label="总步骤" value={formatInt(summary.steps)} />
        <SummaryPill label="工具调用" value={formatInt(summary.toolCalls)} />
        <SummaryPill label="总 token" value={formatInt(summary.totalTokens)} />
        <SummaryPill label="缓存命中" value={formatPercent(summary.cacheHitPercent)} />
        <SummaryPill label="总费用" value={formatCurrency(summary.totalCost)} />
        {sessionDetail?.lastActiveAt ? (
          <SummaryPill label="最近活跃" value={new Date(sessionDetail.lastActiveAt).toLocaleString()} />
        ) : null}
      </div>

      <div className="flex gap-1 border-b border-slate-200/60">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`relative px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.key ? 'text-primary-600' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {tab.label}
            {activeTab === tab.key ? (
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary-500" />
            ) : null}
          </button>
        ))}
      </div>

      {activeTab === 'conversation' ? <ConversationView turns={turns} /> : null}
      {activeTab === 'trajectory' ? <TrajectoryView trajectory={trajectory} /> : null}
      {activeTab === 'stats' ? <StatsView turns={turns} summary={summary} /> : null}
    </div>
  );
};

const SummaryPill: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs ring-1 ring-slate-200/70">
    <span className="text-slate-400">{label}</span>
    <span className="font-semibold tabular-nums text-slate-800">{value}</span>
  </div>
);
