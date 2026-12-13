import { useState } from 'react';
import { ArrowPathIcon, CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import type { UseSessionStateResult } from '../hooks/useSessionState';
import { ConversationView } from './ConversationView';
import { TrajectoryView } from './TrajectoryView';
import { StatsView } from './StatsView';
import { formatCurrency, formatDateTime, formatInt, formatPercent } from './format';

export type SessionDetailTab = 'conversation' | 'trajectory' | 'stats';

const TABS: Array<{ key: SessionDetailTab; label: string }> = [
  { key: 'conversation', label: '对话' },
  { key: 'trajectory', label: '轨迹' },
  { key: 'stats', label: '统计' },
];

interface SessionDetailPanelProps {
  state: UseSessionStateResult;
}

/** 共享面板：会话 ID + 汇总条 + 三 Tab + 四态，抽屉与独立页复用。 */
export const SessionDetailPanel: React.FC<SessionDetailPanelProps> = ({ state }) => {
  const [activeTab, setActiveTab] = useState<SessionDetailTab>('conversation');
  const [copied, setCopied] = useState(false);

  const sessionDetail = state.sessionDetailQuery.data;
  const { turns, summary, trajectory } = state;

  if (!state.selectedSessionId) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-slate-400">
        <div className="mb-2 text-4xl">💬</div>
        <p className="text-sm">请从列表选择会话，或输入会话 ID 查询</p>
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
        ? '你暂无访问该会话的权限'
        : errStatus === 404
          ? '未找到该会话'
          : '会话详情加载失败，请稍后重试';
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
        <p className="text-sm">该会话暂无消息记录</p>
      </div>
    );
  }

  const sessionId = (sessionDetail?.id || state.selectedSessionId || '').trim();

  const copySessionId = async () => {
    if (!sessionId) return;
    const ok = await state.copyText(sessionId);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-xl border border-slate-200/60 bg-white px-4 py-2.5">
        <span className="shrink-0 text-xs text-slate-400">会话 ID</span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700" title={sessionId || '-'}>
          {sessionId || '-'}
        </span>
        {sessionId ? (
          <button
            onClick={copySessionId}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            title="复制会话 ID"
            aria-label="复制会话 ID"
          >
            {copied ? <CheckIcon className="h-3.5 w-3.5 text-emerald-500" /> : <ClipboardDocumentIcon className="h-3.5 w-3.5" />}
            {copied ? '已复制' : '复制'}
          </button>
        ) : null}
      </div>

      <div className="space-y-2 rounded-xl border border-slate-200/60 bg-slate-50/50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <SummaryStat
            text={`${formatInt(summary.turns)} 轮 · ${formatInt(summary.steps)} 步 · ${formatInt(summary.toolCalls)} 次工具`}
          />
          <SummaryStat text={`${formatInt(summary.totalTokens)} Tok · ${formatPercent(summary.cacheHitPercent)} 缓存命中`} />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/60 pt-2 text-xs text-slate-500">
          <TokenStat label="输入" value={formatInt(summary.inputTokens)} />
          <TokenStat label="输出" value={formatInt(summary.outputTokens)} />
          <TokenStat label="推理" value={formatInt(summary.reasoningTokens)} />
          <TokenStat label="缓存读" value={formatInt(summary.cacheRead)} />
          <TokenStat label="缓存写" value={formatInt(summary.cacheWrite)} />
          <TokenStat label="合计" value={formatInt(summary.totalTokens)} />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/60 pt-2 text-xs text-slate-500">
          <span>
            总费用 <span className="font-medium tabular-nums text-slate-700">{formatCurrency(summary.totalCost)}</span>
          </span>
          {sessionDetail?.lastActiveAt ? (
            <span>
              · 最近活跃{' '}
              <span className="font-medium text-slate-700">{formatDateTime(new Date(sessionDetail.lastActiveAt).getTime())}</span>
            </span>
          ) : null}
        </div>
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

const SummaryStat: React.FC<{ text: string }> = ({ text }) => (
  <span className="text-sm font-semibold text-slate-800">{text}</span>
);

const TokenStat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="text-slate-400">{label}</span>
    <span className="font-medium tabular-nums text-slate-700">{value}</span>
  </span>
);
