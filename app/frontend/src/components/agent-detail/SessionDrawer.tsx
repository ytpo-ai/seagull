import React from 'react';
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  ClipboardDocumentIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { useNavigate } from 'react-router-dom';
import { UseSessionStateResult } from './hooks/useSessionState';
import { SessionDetailPanel } from './session/SessionDetailPanel';

interface SessionDrawerProps {
  state: UseSessionStateResult;
  agentId: string;
  agentName?: string;
}

export const SessionDrawer: React.FC<SessionDrawerProps> = ({ state, agentId, agentName }) => {
  const navigate = useNavigate();
  if (!state.isSessionDrawerOpen) return null;

  const sessionDetail = state.sessionDetailQuery.data;
  const displaySessionId = (sessionDetail?.id || state.selectedSessionId || '').trim();
  const displaySessionIdTail = displaySessionId.length > 18 ? `...${displaySessionId.slice(-18)}` : displaySessionId;
  const canOpenFullscreen = !!agentId && !!displaySessionId;

  return (
    <div className="fixed inset-0 z-40">
      <button
        className="absolute inset-0 bg-slate-900/20 backdrop-blur-sm"
        onClick={() => state.setIsSessionDrawerOpen(false)}
        aria-label="关闭 Session 详情抽屉"
      />
      <aside className="absolute right-0 top-0 h-full w-[96vw] max-w-4xl bg-white shadow-2xl ring-1 ring-slate-200/50">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-slate-200/60 px-6 py-4">
            <div className="min-w-0 flex-1 pr-4">
              <p className="text-lg font-semibold text-slate-900">Session 详情</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1">
                  <span className="text-slate-400">Session ID</span>
                  <span className="max-w-[180px] truncate font-mono text-slate-700" title={displaySessionId || '-'}>
                    {displaySessionIdTail || '-'}
                  </span>
                  {displaySessionId ? (
                    <button
                      onClick={() => state.copyText(displaySessionId)}
                      className="rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-600"
                      title="复制 Session ID"
                      aria-label="复制 Session ID"
                    >
                      <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </span>
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1">
                  <span className="mr-1 text-slate-400">Agent</span>
                  <span className="max-w-[180px] truncate text-slate-700" title={agentName || '-'}>
                    {agentName || '-'}
                  </span>
                </span>
                {sessionDetail?.metadata?.source ? (
                  <span className="inline-flex items-center rounded-full bg-violet-100 px-2.5 py-1">
                    <span className="mr-1 text-violet-500">来源</span>
                    <span className="text-violet-700">{String(sessionDetail.metadata.source)}</span>
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {sessionDetail ? (
                <button
                  onClick={state.handleCopySessionContent}
                  className="inline-flex items-center rounded-lg bg-primary-50 px-3 py-1.5 text-xs font-medium text-primary-600 transition-colors hover:bg-primary-100"
                >
                  <ClipboardDocumentIcon className="mr-1.5 h-3.5 w-3.5" />
                  复制会话
                </button>
              ) : null}
              <button
                onClick={() => {
                  state.sessionDetailQuery.refetch();
                  state.sessionListQuery.refetch();
                }}
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                aria-label="刷新 Session 内容"
                title="刷新 Session 内容"
              >
                <ArrowPathIcon className={`h-5 w-5 ${state.sessionDetailQuery.isFetching ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={() => navigate(`/agents/${agentId}/sessions/${displaySessionId}`)}
                disabled={!canOpenFullscreen}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="全屏打开"
                title="全屏打开"
              >
                <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                全屏打开
              </button>
              <button
                onClick={() => state.setIsSessionDrawerOpen(false)}
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                aria-label="关闭抽屉"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {state.sessionCopyNotice ? <p className="mb-3 text-xs font-medium text-emerald-600">{state.sessionCopyNotice}</p> : null}
            <SessionDetailPanel state={state} />
          </div>
        </div>
      </aside>
    </div>
  );
};
