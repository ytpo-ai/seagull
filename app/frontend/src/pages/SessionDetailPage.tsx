import React, { useEffect } from 'react';
import { ArrowLeftIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { useNavigate, useParams } from 'react-router-dom';
import { useSessionState } from '../components/agent-detail/hooks/useSessionState';
import { useAgentDetail } from '../components/agent-detail/hooks/useAgentDetail';
import { SessionDetailPanel } from '../components/agent-detail/session/SessionDetailPanel';

/** 独立全屏页：读 `/agents/:agentId/sessions/:sessionId`，可深链访问。 */
export const SessionDetailPage: React.FC = () => {
  const { agentId = '', sessionId = '' } = useParams<{ agentId: string; sessionId: string }>();
  const navigate = useNavigate();
  const state = useSessionState(agentId, { list: false });
  const { data: agent } = useAgentDetail(agentId);
  const { setSelectedSessionId } = state;

  useEffect(() => {
    const sid = (sessionId || '').trim();
    if (!sid) return;
    setSelectedSessionId(sid);
  }, [sessionId, setSelectedSessionId]);

  return (
    <div className="space-y-4">
      <button
        onClick={() => navigate(`/agents/${agentId}`)}
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 transition-colors hover:text-slate-700"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        返回 Agent 详情
      </button>

      <div className="rounded-xl border border-slate-200/60 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-slate-900">{agent?.name || '会话详情'}</h1>
          <button
            onClick={() => state.sessionDetailQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            <ArrowPathIcon className={`h-4 w-4 ${state.sessionDetailQuery.isFetching ? 'animate-spin' : ''}`} />
            刷新
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/60 bg-white p-5 shadow-sm">
        <SessionDetailPanel state={state} />
      </div>
    </div>
  );
};

export default SessionDetailPage;
