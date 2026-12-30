import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from 'react-query';
import { ArrowLeftIcon } from '@heroicons/react/24/outline';
import { queryKeys, invalidate } from '../lib/queryKeys';
import { Badge, Button, ConfirmDialog } from '../components/ui';
import {
  workQueueService,
  WorkItem,
  WorkItemHistoryEntry,
  TaskSession,
} from '../services/workQueueService';
import { EditTaskModal } from './WorkQueue';
import {
  ACTION_LABELS,
  PRIORITY_LABELS,
  SESSION_STATUS_LABELS,
  STATUS_LABELS,
  currentUserId,
  formatDateTime,
  historyStatusOf,
  isEditableStatus,
  statusBadgeVariant,
  statusText,
  statusVariant,
} from '../lib/work-queue-display';
import { useWorkItemNameMaps } from '../hooks/use-work-item-name-maps';

/**
 * 工作项详情独立页（REQ-0277）：路由 `/work-queue/:id`。
 * 由原 TaskDetailModal 抽屉迁移而来，支持直链访问、返回、编辑与归档。
 */
const WorkItemDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { nameOf, nameOfBot, nameOfProject, nameOfSkill } = useWorkItemNameMaps();
  const me = currentUserId();

  const [error, setError] = useState('');
  const [sessions, setSessions] = useState<TaskSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [showEdit, setShowEdit] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(new Set());

  useEffect(() => {
    setExpandedNotes(new Set());
  }, [id]);

  const toggleNote = useCallback((key: string) => {
    setExpandedNotes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const workQuery = useQuery(
    queryKeys.workQueue.detail(id),
    () => workQueueService.get(id as string),
    { enabled: !!id },
  );
  const item = workQuery.data;
  const childrenQuery = useQuery(
    queryKeys.workQueue.children(id),
    () => workQueueService.list({ parentId: id, pageSize: 50 }),
    { enabled: !!id && item?.type === 'requirement' },
  );
  const children = childrenQuery.data?.items || [];

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setSessionsLoading(true);
    workQueueService
      .listSessions(id)
      .then((list) => {
        if (!cancelled) setSessions(list || []);
      })
      .catch(() => {
        if (!cancelled) setSessions([]);
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, item?.updatedAt]);

  const refresh = useCallback(() => invalidate.workQueue(queryClient), [queryClient]);

  const run = useCallback(
    async (fn: () => Promise<WorkItem>) => {
      setError('');
      try {
        await fn();
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [refresh],
  );

  const confirmArchive = useCallback(async () => {
    if (!item) return;
    setError('');
    setArchiveLoading(true);
    try {
      await workQueueService.cancel(item.id, me);
      await refresh();
      setShowArchive(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setArchiveLoading(false);
    }
  }, [item, me, refresh]);

  if (workQuery.isLoading) {
    return (
      <div className="p-6 mx-auto">
        <div className="text-center text-muted-foreground py-16">加载中…</div>
      </div>
    );
  }

  if (workQuery.error || !item) {
    return (
      <div className="p-6 mx-auto">
        <div className="flex items-center gap-3 mb-4">
          <Button variant="secondary" size="sm" onClick={() => navigate('/work-queue')}>
            <ArrowLeftIcon className="h-4 w-4 mr-1" />
            返回
          </Button>
        </div>
        <div className="p-3 bg-destructive/10 text-destructive rounded-lg text-sm">
          {(workQuery.error as Error)?.message || '任务不存在或无法查看'}
        </div>
      </div>
    );
  }

  const isExecutor = !!item.executorId && item.executorId === me;
  const canArchive = item.status !== 'done' && item.status !== 'cancelled';

  const actions: Array<{ label: string; run: () => Promise<WorkItem> }> = [];
  if (item.status === 'bot-completed' && isExecutor) {
    actions.push({ label: '提交验收', run: () => workQueueService.submit(item.id, me) });
  }
  if (item.isBlocked) {
    actions.push({ label: '解除阻塞', run: () => workQueueService.unblock(item.id, me) });
  }

  const fields: Array<{ label: string; value: React.ReactNode }> = [
    {
      label: 'ID',
      value: <span className="font-mono text-xs break-all">{item.id}</span>,
    },
    {
      label: '编号',
      value: item.number ? <span className="font-mono">{item.number}</span> : '—',
    },
    { label: '负责人', value: nameOf(item.assignee) || '未分配' },
    { label: '执行Bot', value: nameOfBot(item.executorId) || '未分配' },
    { label: '项目', value: item.projectId ? nameOfProject(item.projectId) : '—' },
    {
      label: '优先级',
      value: item.priority ? PRIORITY_LABELS[item.priority] || item.priority : '—',
    },
    { label: '标签', value: item.tags && item.tags.length > 0 ? item.tags.join('、') : '—' },
    ...(item.dueAt ? [{ label: '截止', value: formatDateTime(item.dueAt) }] : []),
    ...(item.isBlocked && item.blockReason
      ? [{ label: '阻塞原因', value: item.blockReason }]
      : []),
  ];

  const actorLabel = (h: WorkItemHistoryEntry): string => {
    if (h.actorType === 'system') return '系统';
    if (h.actorType === 'bot') return nameOfBot(h.actorId) || 'Bot';
    if (h.actorType === 'human') return nameOf(h.actorId) || '人工';
    if (!h.actorId) return '系统';
    const botName = nameOfBot(h.actorId);
    if (botName && botName !== h.actorId) return botName;
    return nameOf(h.actorId) || h.actorId;
  };

  const historyRows = [...(item.history || [])].reverse();
  const completionNote =
    [...(item.history || [])]
      .reverse()
      .find((h) => h.action === 'bot-completed' && String(h.note || '').trim().length > 0)?.note || '';

  return (
    <div className="p-6 mx-auto">
      {/* 顶部：返回 + 标题 + 状态徽标 + 编辑/归档 */}
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="secondary" size="sm" onClick={() => navigate('/work-queue')}>
            <ArrowLeftIcon className="h-4 w-4 mr-1" />
            返回
          </Button>
          <h1 className="text-xl font-semibold text-foreground truncate">
            {item.number || item.id}
          </h1>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <Badge variant={statusBadgeVariant(item)}>{statusText(item)}</Badge>
            {item.isBlocked && <Badge variant="error">阻塞</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isEditableStatus(item.status) && (
            <Button variant="secondary" size="sm" onClick={() => setShowEdit(true)}>
              编辑
            </Button>
          )}
          {canArchive && (
            <Button variant="secondary" size="sm" onClick={() => setShowArchive(true)}>
              归档
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-3 mb-5 rounded-lg border border-border bg-muted/20 p-4 text-sm">
        {fields.map((field) => (
          <div key={field.label} className="min-w-0">
            <div className="text-xs text-muted-foreground mb-0.5">{field.label}</div>
            <div className="text-foreground break-words">{field.value}</div>
          </div>
        ))}
      </div>

      <div className="mb-5">
        <h3 className="text-sm font-medium text-foreground mb-2">状态跟踪</h3>
        {historyRows.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂无状态记录</p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/50 text-xs text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium">人/bot 操作</th>
                  <th className="px-3 py-2 text-left font-medium">操作后状态</th>
                  <th className="px-3 py-2 text-left font-medium">时间</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map((h, i) => {
                  const status = historyStatusOf(h);
                  const note = h.note || h.reason || '';
                  const noteKey = `${h.at}-${h.action}-${i}`;
                  const noteExpanded = expandedNotes.has(noteKey);
                  return (
                    <React.Fragment key={noteKey}>
                      <tr className="border-t border-border align-top">
                        <td className="px-3 py-2 font-medium text-foreground">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span>
                              {actorLabel(h)} · {ACTION_LABELS[h.action] || h.action}
                            </span>
                            {note && (
                              <button
                                type="button"
                                onClick={() => toggleNote(noteKey)}
                                className="text-xs font-normal text-primary hover:underline cursor-pointer"
                              >
                                {noteExpanded ? '收起备注' : '展开备注'}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          {status ? (
                            <Badge variant={statusVariant(status)}>{STATUS_LABELS[status]}</Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                          {h.at ? new Date(h.at).toLocaleString() : ''}
                        </td>
                      </tr>
                      {note && noteExpanded && (
                        <tr className="border-t border-border/50 bg-muted/20">
                          <td colSpan={3} className="px-3 py-2 text-xs text-muted-foreground break-words">
                            <span className="font-medium text-foreground/70">备注：</span>
                            {note}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <h2 className="text-base font-semibold text-foreground mb-2">{item.title}</h2>

      {item.description && (
        <div className="mb-4 text-sm text-foreground whitespace-pre-wrap break-words">{item.description}</div>
      )}

          {item.skills && item.skills.length > 0 && (
            <div className="mb-4">
              <p className="text-xs font-medium text-foreground mb-1">关联技能</p>
              <div className="flex flex-wrap gap-1">
                {item.skills.map((skillId) => (
                  <span key={skillId} className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">
                    {nameOfSkill(skillId)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {error && <div className="mb-3 p-3 bg-destructive/10 text-destructive rounded-lg text-sm">{error}</div>}

          {actions.length > 0 && (
            <div className="flex gap-2 mb-5 flex-wrap">
              {actions.map((a) => (
                <Button key={a.label} variant="secondary" size="sm" onClick={() => void run(a.run)}>
                  {a.label}
                </Button>
              ))}
            </div>
          )}

          {item.type === 'requirement' && children.length > 0 && (
            <div className="mb-5">
              <h3 className="text-sm font-medium text-foreground mb-2">子任务（{children.length}）</h3>
              <ul className="space-y-1">
                {children.map((c) => (
                  <li key={c.id} className="text-xs text-muted-foreground flex items-center gap-2">
                    <span className="shrink-0 text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">
                      {STATUS_LABELS[c.status]}
                    </span>
                    <span className="truncate">{c.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {completionNote && (
            <div className="mb-5">
              <h3 className="text-sm font-medium text-foreground mb-2">完成备注</h3>
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-sm text-foreground whitespace-pre-wrap break-words">
                {completionNote}
              </div>
            </div>
          )}

          <div>
            <h3 className="text-sm font-medium text-foreground mb-2">执行会话</h3>
            {sessionsLoading ? (
              <p className="text-xs text-muted-foreground">加载中…</p>
            ) : sessions.length === 0 ? (
              <p className="text-xs text-muted-foreground">暂无执行会话</p>
            ) : (
              <ul className="space-y-2">
                {sessions.map((s) => (
                  <li
                    key={s.sessionId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm">
                        <Badge variant={s.status === 'active' ? 'info' : 'muted'}>
                          {SESSION_STATUS_LABELS[s.status] || s.status}
                        </Badge>
                        <span className="font-medium text-foreground truncate">
                          {nameOfBot(s.agentId) || s.agentId}
                        </span>
                        {s.createdAt && (
                          <span className="text-xs text-muted-foreground shrink-0">
                            {new Date(s.createdAt).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs text-muted-foreground break-all">{s.sessionId}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          void navigator.clipboard?.writeText(s.sessionId);
                        }}
                      >
                        复制
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => navigate(`/agents/${s.agentId}/sessions/${s.sessionId}`)}
                      >
                        查看会话
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

      {showEdit && (
        <EditTaskModal
          item={item}
          onClose={() => setShowEdit(false)}
          onSaved={() => {
            setShowEdit(false);
            void refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={showArchive}
        onClose={() => {
          if (!archiveLoading) setShowArchive(false);
        }}
        onConfirm={() => void confirmArchive()}
        title="归档任务"
        description={
          item ? (
            <>确定归档「{item.title}」？归档后可在「已归档」状态查看，不可撤销。</>
          ) : null
        }
        confirmText="归档"
        cancelText="取消"
        variant="danger"
        loading={archiveLoading}
      />
    </div>
  );
};

export default WorkItemDetailPage;
