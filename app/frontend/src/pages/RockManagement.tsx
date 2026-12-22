import React, { useState } from 'react';
import { useQuery } from 'react-query';
import {
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ComputerDesktopIcon,
  UserIcon,
  ServerStackIcon,
} from '@heroicons/react/24/outline';
import { Badge, Button, Input, Select, Sheet } from '../components/ui';
import { connectorService, RockInfo } from '../services/connectorService';
import { employeeService } from '../services/employeeService';
import { queryKeys } from '../lib/queryKeys';

/** 相对时间展示（心跳）。 */
function relativeTime(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds} 秒前`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

const RockCard: React.FC<{ rock: RockInfo; onOpen: () => void }> = ({ rock, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 text-left shadow-sm transition-shadow hover:shadow-md"
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <ComputerDesktopIcon className="h-5 w-5 shrink-0 text-gray-400" />
        <span className="truncate text-sm font-semibold text-gray-900">{rock.name}</span>
      </div>
      <Badge variant={rock.online ? 'success' : 'neutral'}>{rock.online ? '在线' : '离线'}</Badge>
    </div>

    <div className="space-y-1.5 text-sm">
      <div className="flex items-center gap-2 text-gray-600">
        <UserIcon className="h-4 w-4 shrink-0 text-gray-400" />
        <span className="truncate">{rock.employeeName || '—'}</span>
      </div>
      <div className="flex items-center gap-2 text-gray-600">
        <ServerStackIcon className="h-4 w-4 shrink-0 text-gray-400" />
        <span className="font-mono text-xs">{rock.ipAddress || '—'}</span>
      </div>
      <div className="flex items-center gap-2">
        <Badge variant={rock.executingTaskCount > 0 ? 'info' : 'neutral'}>
          {rock.executingTaskCount > 0 ? '执行中' : '空闲'}
        </Badge>
        {rock.executingTaskCount > 0 && (
          <span className="text-xs text-gray-600">{rock.executingTaskCount} 个任务</span>
        )}
      </div>
    </div>

    <div className="flex items-center justify-between border-t border-gray-100 pt-2 text-xs text-gray-400">
      <span title={rock.lastHeartbeatAt ? new Date(rock.lastHeartbeatAt).toLocaleString() : undefined}>
        {rock.lastHeartbeatAt ? `心跳 ${relativeTime(rock.lastHeartbeatAt)}` : '从未'}
      </span>
      <ChevronRightIcon className="h-4 w-4 text-gray-300" />
    </div>
  </button>
);

const RockManagement: React.FC = () => {
  const [q, setQ] = useState('');
  const [online, setOnline] = useState('');
  const [executing, setExecuting] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [sort, setSort] = useState('created');
  const [page, setPage] = useState(1);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const pageSize = 12;

  const { data, isLoading, isError, refetch, isFetching } = useQuery(
    queryKeys.rocks.list({ q, online, executing, employeeId, sort, page, pageSize }),
    () => connectorService.listRocks({ q, online, executing, employeeId, sort, page, pageSize }),
    { refetchInterval: autoRefresh ? 15_000 : false, keepPreviousData: true },
  );

  const { data: employees = [] } = useQuery(queryKeys.employees.organization, employeeService.getEmployees);

  const { data: detail } = useQuery(
    queryKeys.rocks.detail(selectedClientId),
    () => (selectedClientId ? connectorService.getRock(selectedClientId) : null),
    { enabled: Boolean(selectedClientId) },
  );

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const resetPage = () => setPage(1);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-gray-900">Rock端</h2>
        <p className="mt-1 text-sm text-gray-500">员工本地工作台（Rock）在线与执行状态巡检。</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="w-56"
          placeholder="按名称 / IP 搜索"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            resetPage();
          }}
        />
        <Select
          className="w-28"
          value={online}
          onChange={(e) => {
            setOnline(e.target.value);
            resetPage();
          }}
        >
          <option value="">全部状态</option>
          <option value="online">在线</option>
          <option value="offline">离线</option>
        </Select>
        <Select
          className="w-28"
          value={executing}
          onChange={(e) => {
            setExecuting(e.target.value);
            resetPage();
          }}
        >
          <option value="">全部执行</option>
          <option value="executing">执行中</option>
          <option value="idle">空闲</option>
        </Select>
        <Select
          className="w-40"
          value={employeeId}
          onChange={(e) => {
            setEmployeeId(e.target.value);
            resetPage();
          }}
        >
          <option value="">全部员工</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name || emp.id}
            </option>
          ))}
        </Select>
        <Select
          className="w-32"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            resetPage();
          }}
        >
          <option value="created">按创建时间</option>
          <option value="heartbeat">按最近心跳</option>
        </Select>

        <div className="ml-auto flex items-center gap-2">
          <Button
            variant={autoRefresh ? 'primary' : 'secondary'}
            onClick={() => setAutoRefresh((prev) => !prev)}
          >
            自动刷新：{autoRefresh ? '开' : '关'}
          </Button>
          <Button variant="secondary" onClick={() => refetch()} loading={isFetching}>
            <span className="inline-flex items-center gap-1">
              <ArrowPathIcon className="h-3.5 w-3.5" />
              刷新
            </span>
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-400">加载中…</p>
      ) : isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          加载失败，请稍后重试。
          <button type="button" onClick={() => refetch()} className="ml-2 underline">
            重试
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-md border border-gray-200 bg-white px-4 py-10 text-center text-sm text-gray-400">
          暂无 Rock，请在个人中心生成 connector key 并完成 Rock 接入。
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((rock) => (
            <RockCard key={rock.clientId} rock={rock} onOpen={() => setSelectedClientId(rock.clientId)} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm text-gray-600">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            <ChevronLeftIcon className="h-4 w-4" />
          </Button>
          <span>
            第 {page} / {totalPages} 页
          </span>
          <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
            <ChevronRightIcon className="h-4 w-4" />
          </Button>
        </div>
      )}

      <Sheet open={Boolean(selectedClientId)} onClose={() => setSelectedClientId(null)} title="Rock 详情" width="max-w-xl">
        {detail && (
          <div className="space-y-6">
            <section>
              <h4 className="mb-2 text-sm font-semibold text-gray-900">基础信息</h4>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">名称</dt>
                  <dd className="text-gray-900">{detail.name}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">员工</dt>
                  <dd className="text-gray-900">{detail.employeeName || '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">IP</dt>
                  <dd className="font-mono text-gray-900">{detail.ipAddress || '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">在线状态</dt>
                  <dd>
                    <Badge variant={detail.online ? 'success' : 'neutral'}>{detail.online ? '在线' : '离线'}</Badge>
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">最近心跳</dt>
                  <dd className="text-gray-900">
                    {detail.lastHeartbeatAt ? new Date(detail.lastHeartbeatAt).toLocaleString() : '从未'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">最近活动</dt>
                  <dd className="text-gray-900">
                    {detail.lastSeenAt ? new Date(detail.lastSeenAt).toLocaleString() : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">Key 前缀</dt>
                  <dd className="font-mono text-gray-900">{detail.keyPrefix}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">创建时间</dt>
                  <dd className="text-gray-900">{detail.createdAt ? new Date(detail.createdAt).toLocaleString() : '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-500">状态</dt>
                  <dd>
                    <Badge variant={detail.isActive ? 'success' : 'neutral'}>{detail.isActive ? '有效' : '已吊销'}</Badge>
                  </dd>
                </div>
              </dl>
              <p className="mt-3 font-mono text-xs text-gray-400">{detail.clientId}</p>
            </section>

            <section>
              <h4 className="mb-2 text-sm font-semibold text-gray-900">执行中任务（{detail.executingTasks.length}）</h4>
              {detail.executingTasks.length === 0 ? (
                <p className="text-sm text-gray-400">当前无执行中任务</p>
              ) : (
                <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                  {detail.executingTasks.map((task) => (
                    <li key={task.sessionId} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-gray-900">{task.agentBotName}</p>
                        <p className="truncate font-mono text-xs text-gray-400">
                          {task.taskId || task.sessionId}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-gray-500">
                        {task.startedAt ? new Date(task.startedAt).toLocaleString() : '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </Sheet>
    </div>
  );
};

export default RockManagement;
