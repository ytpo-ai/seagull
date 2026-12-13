import { useEffect, useMemo, useState } from 'react';
import { useQuery } from 'react-query';
import { AGENT_DETAIL_QUERY_KEYS, DEFAULT_SESSION_PAGE_SIZE } from '../constants';
import { agentService, AgentRuntimeSession } from '../../../services/agentService';
import { deriveSessionSummary, deriveSessionTurns, deriveTrajectory } from '../session/derive';

interface UseSessionStateOptions {
  /** 是否启用会话列表查询（独立全屏页可关闭，仅查详情）。默认 true。 */
  list?: boolean;
}

export const useSessionState = (agentId: string, options?: UseSessionStateOptions) => {
  const withList = options?.list !== false;

  const [sessionKeyword, setSessionKeyword] = useState('');
  const [sessionSource, setSessionSource] = useState('');
  const [sessionIdInput, setSessionIdInput] = useState('');
  const [sessionPage, setSessionPage] = useState(1);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [isSessionDrawerOpen, setIsSessionDrawerOpen] = useState(false);
  const [sessionCopyNotice, setSessionCopyNotice] = useState('');

  const sessionListQuery = useQuery(
    AGENT_DETAIL_QUERY_KEYS.sessions(agentId, sessionKeyword, sessionPage, sessionSource),
    () =>
      agentService.getAgentRuntimeSessions({
        ownerType: 'agent',
        ownerId: agentId,
        keyword: sessionKeyword.trim() || undefined,
        source: sessionSource.trim() || undefined,
        page: sessionPage,
        pageSize: DEFAULT_SESSION_PAGE_SIZE,
      }),
    { enabled: !!agentId && withList, keepPreviousData: true },
  );

  const sessionDetailQuery = useQuery(
    AGENT_DETAIL_QUERY_KEYS.sessionDetail(selectedSessionId),
    () => agentService.getAgentRuntimeSession(selectedSessionId),
    {
      enabled: !!selectedSessionId,
      retry: false,
    },
  );

  const sessions = sessionListQuery.data?.sessions || [];
  const totalSessionPages = sessionListQuery.data?.totalPages || 1;

  useEffect(() => {
    if (selectedSessionId) return;
    if (sessions.length === 0) return;
    setSelectedSessionId(sessions[0].id);
  }, [sessions, selectedSessionId]);

  const turns = useMemo(
    () => deriveSessionTurns(sessionDetailQuery.data?.messages, sessionDetailQuery.data?.parts),
    [sessionDetailQuery.data],
  );

  const summary = useMemo(() => deriveSessionSummary(turns, sessionDetailQuery.data), [turns, sessionDetailQuery.data]);

  const trajectory = useMemo(() => deriveTrajectory(turns), [turns]);

  const copyText = async (text: string): Promise<boolean> => {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const buildSessionClipboardText = (session: AgentRuntimeSession): string => {
    const lines: string[] = [
      `Session: ${session.id || '-'}`,
      `Title: ${session.title || '-'}`,
      `Status: ${session.status || '-'}`,
      `Type: ${session.sessionType || '-'}`,
      `Owner: ${session.ownerType || '-'} / ${session.ownerId || '-'}`,
      `Total Tokens: ${typeof session.totalTokens?.total === 'number' ? session.totalTokens.total : 0}`,
      `Total Cost: ${typeof session.totalCost === 'number' ? session.totalCost : 0}`,
      `Last Active: ${session.lastActiveAt ? new Date(session.lastActiveAt).toLocaleString() : '-'}`,
      `Created At: ${session.createdAt ? new Date(session.createdAt).toLocaleString() : '-'}`,
      '',
      'Context',
      `- Plan: ${session.planContext?.linkedPlanId || '-'}`,
      `- Task: ${session.planContext?.linkedTaskId || '-'}`,
      `- Meeting: ${session.meetingContext?.meetingId || '-'}`,
      `- Agenda: ${session.meetingContext?.agendaId || '-'}`,
      '',
      'Messages',
    ];

    if (!session.messages?.length) {
      lines.push('- (no messages)');
      return lines.join('\n');
    }

    session.messages.forEach((message, index) => {
      lines.push(
        `\n[${index + 1}] ${message.role} | ${message.status || 'completed'} | ${message.timestamp ? new Date(message.timestamp).toLocaleString() : '-'}`,
      );
      if (message.runId) lines.push(`run: ${message.runId}`);
      if (message.taskId) lines.push(`task: ${message.taskId}`);
      lines.push(message.content || '-');
    });

    return lines.join('\n');
  };

  const handleCopySessionContent = async () => {
    const session = sessionDetailQuery.data;
    if (!session) return;
    const copied = await copyText(buildSessionClipboardText(session));
    setSessionCopyNotice(copied ? '会话内容已复制到剪贴板' : '复制失败，请检查浏览器剪贴板权限');
    window.setTimeout(() => setSessionCopyNotice(''), 2000);
  };

  const clearSessionFilter = () => {
    setSessionKeyword('');
    setSessionSource('');
    setSessionIdInput('');
    setSessionPage(1);
    setSelectedSessionId('');
    setIsSessionDrawerOpen(false);
  };

  return {
    sessionKeyword,
    setSessionKeyword,
    sessionSource,
    setSessionSource,
    sessionIdInput,
    setSessionIdInput,
    sessionPage,
    setSessionPage,
    selectedSessionId,
    setSelectedSessionId,
    isSessionDrawerOpen,
    setIsSessionDrawerOpen,
    sessionCopyNotice,
    setSessionCopyNotice,
    sessionListQuery,
    sessionDetailQuery,
    sessions,
    totalSessionPages,
    turns,
    summary,
    trajectory,
    copyText,
    buildSessionClipboardText,
    handleCopySessionContent,
    clearSessionFilter,
  };
};

export type UseSessionStateResult = ReturnType<typeof useSessionState>;
