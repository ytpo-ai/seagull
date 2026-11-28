import React, { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import projectService from '../services/projectService';
import { agentService } from '../services/agentService';
import type { AgentBusinessRole } from '../services/agentService';
import { employeeService } from '../services/employeeService';
import type { ProjectApiKey, CreateApiKeyResponse, Agent } from '../types';
import {
  ArrowLeftIcon,
  ArrowTopRightOnSquareIcon,
  KeyIcon,
  PlusIcon,
  TrashIcon,
  ClipboardIcon,
  MapPinIcon,
  UserGroupIcon,
  CheckIcon,
  CommandLineIcon,
} from '@heroicons/react/24/outline';
import { authService } from '../services/authService';
import { resolveAgentRoleDisplayName } from '../components/agent-detail/utils';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';

type TabType = 'info' | 'agents' | 'members' | 'api-keys';

const ProjectDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, showToast, clearToast } = useToast();

  const [activeTab, setActiveTab] = useState<TabType>('info');
  const [showCreateKey, setShowCreateKey] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyRaw, setNewKeyRaw] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [agentSearch, setAgentSearch] = useState('');
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const [pendingRemoveAgent, setPendingRemoveAgent] = useState<Agent | null>(null);
  const [pendingRevokeKey, setPendingRevokeKey] = useState<ProjectApiKey | null>(null);
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [pendingRemoveMember, setPendingRemoveMember] = useState<{ id: string; name: string } | null>(null);

  const {
    data: project,
    isLoading,
    error: projectError,
    refetch: refetchProject,
  } = useQuery(['project', id], () => projectService.getProject(id!), { enabled: !!id });

  const { data: apiKeys, isLoading: loadingApiKeys } = useQuery(
    ['project-api-keys', id],
    () => projectService.getApiKeys(id!),
    { enabled: !!id },
  );

  const { data: projectAgents, isLoading: loadingAgents, refetch: refetchAgents } = useQuery(
    ['project-agents', id],
    () => projectService.getProjectAgents(id!),
    { enabled: !!id },
  );

  const { data: allAgents, isLoading: loadingAllAgents } = useQuery(
    ['available-agents-for-project', id],
    () => agentService.getAgents(),
    { enabled: showAddAgent, refetchOnMount: true, staleTime: 0 },
  );

  const { data: businessRoles } = useQuery('agentBusinessRoles', () => agentService.getRoles('all'));

  const { data: employees = [] } = useQuery('employees-organization', () =>
    employeeService.getEmployees(),
  );

  const { data: members, refetch: refetchMembers } = useQuery(
    ['project-members', id],
    () => projectService.listMembers(id!),
    { enabled: !!id },
  );

  const roleMap = useMemo(() => {
    const map = new Map<string, AgentBusinessRole>();
    for (const role of businessRoles || []) {
      if (role?.id) map.set(role.id, role);
    }
    return map;
  }, [businessRoles]);

  const employeeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employees) {
      map.set(emp.id, emp.name || emp.email || emp.id);
    }
    return map;
  }, [employees]);

  const memberIds = useMemo(() => new Set(members?.memberIds || []), [members]);
  const adminIdSet = useMemo(() => new Set(members?.adminIds || []), [members]);
  const availableMembers = useMemo(
    () =>
      employees
        .filter((emp: any) => !memberIds.has(emp.id))
        .filter(
          (emp: any) =>
            !memberSearch ||
            (emp.name || '').toLowerCase().includes(memberSearch.toLowerCase()) ||
            (emp.email || '').toLowerCase().includes(memberSearch.toLowerCase()),
        ),
    [employees, memberIds, memberSearch],
  );

  const deleteMutation = useMutation((pid: string) => projectService.deleteProject(pid), {
    onSuccess: () => {
      queryClient.invalidateQueries('projects');
      showToast('success', '项目已删除');
      navigate('/projects');
    },
    onError: (err: any) => {
      showToast('error', err?.response?.data?.message || '删除失败，请稍后重试');
    },
  });

  const createKeyMutation = useMutation(
    () => projectService.createApiKey(id!, { name: newKeyName }),
    {
      onSuccess: (data: CreateApiKeyResponse) => {
        queryClient.invalidateQueries(['project-api-keys', id]);
        setNewKeyRaw(data.rawKey);
      },
      onError: (err: any) => {
        showToast('error', err?.response?.data?.message || '生成失败，请稍后重试');
      },
    },
  );

  const revokeKeyMutation = useMutation(
    (keyId: string) => projectService.revokeApiKey(id!, keyId),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['project-api-keys', id]);
        setPendingRevokeKey(null);
        showToast('success', 'API Key 已撤销');
      },
      onError: (err: any) => {
        showToast('error', err?.response?.data?.message || '撤销失败，请稍后重试');
      },
    },
  );

  const assignAgentMutation = useMutation(
    (agentId: string) => projectService.assignAgent(id!, agentId),
    {
      onSuccess: () => {
        refetchAgents();
        setShowAddAgent(false);
        setAgentSearch('');
      },
      onError: (err: any) => {
        showToast('error', err?.response?.data?.message || '分配失败，请稍后重试');
      },
    },
  );

  const removeAgentMutation = useMutation(
    (agentId: string) => projectService.removeAgent(id!, agentId),
    {
      onSuccess: () => {
        refetchAgents();
        setPendingRemoveAgent(null);
        showToast('success', '已从项目移除 Agent');
      },
      onError: (err: any) => {
        showToast('error', err?.response?.data?.message || '移除失败，请稍后重试');
      },
    },
  );

  const setRoleMutation = useMutation(
    ({ agentId, projectRole }: { agentId: string; projectRole: 'manager' | 'member' }) =>
      projectService.setAgentProjectRole(id!, agentId, projectRole),
    {
      onSuccess: () => {
        refetchAgents();
        showToast('success', '已更新 Agent 项目角色');
      },
      onError: (err: any) => {
        showToast('error', err?.response?.data?.message || '更新角色失败，请稍后重试');
      },
    },
  );

  const addMemberMutation = useMutation(
    (employeeId: string) => projectService.addMember(id!, employeeId),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['project', id]);
        refetchMembers();
        setShowAddMember(false);
        setMemberSearch('');
        showToast('success', '已添加项目成员');
      },
      onError: (err: any) => {
        showToast('error', err?.response?.data?.message || '添加成员失败，请稍后重试');
      },
    },
  );

  const removeMemberMutation = useMutation(
    (employeeId: string) => projectService.removeMember(id!, employeeId),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['project', id]);
        refetchMembers();
        setPendingRemoveMember(null);
        showToast('success', '已移除项目成员');
      },
      onError: (err: any) => {
        showToast('error', err?.response?.data?.message || '移除成员失败，请稍后重试');
      },
    },
  );

  const handleCopyKey = async () => {
    if (!newKeyRaw) return;
    try {
      await navigator.clipboard.writeText(newKeyRaw);
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    } catch {
      showToast('error', '复制失败，请手动复制');
    }
  };

  const handleCloseCreateKey = () => {
    setShowCreateKey(false);
    setNewKeyName('');
    setNewKeyRaw(null);
    setCopyFeedback(false);
  };

  const handleExternalLinkClick = async () => {
    if (!project?.externalLink) return;
    try {
      const result = await authService.generateGenericRedirectToken();
      const baseUrl = project.externalLink.replace(/\/$/, '');
      const separator = baseUrl.includes('?') ? '&' : '?';
      const targetUrl = `${baseUrl}${separator}token=${encodeURIComponent(result.redirectToken)}`;
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } catch {
      showToast('error', '打开外部链接失败，请稍后重试');
    }
  };

  const availableAgents =
    allAgents
      ?.filter((a: Agent) => !projectAgents?.some((pa: Agent) => pa.id === a.id))
      .filter(
        (a: Agent) =>
          !agentSearch || a.name.toLowerCase().includes(agentSearch.toLowerCase()),
      ) || [];

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (projectError) {
    const isNotFound = (projectError as any)?.response?.status === 404;
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-center">
          <p className="text-lg font-medium text-destructive">
            {isNotFound ? '项目不存在' : '加载失败'}
          </p>
          {!isNotFound && (
            <p className="text-sm mt-1 text-muted-foreground">
              {(projectError as any)?.message || '未知错误'}
            </p>
          )}
          <div className="mt-4 flex justify-center space-x-3">
            <Button variant="secondary" size="md" onClick={() => navigate('/projects')}>
              返回列表
            </Button>
            {!isNotFound && (
              <Button variant="primary" size="md" onClick={() => refetchProject()}>
                重试
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-center">
          <p className="text-lg font-medium text-foreground">项目不存在</p>
          <Button
            variant="secondary"
            size="md"
            className="mt-4"
            onClick={() => navigate('/projects')}
          >
            返回列表
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6 max-w-5xl mx-auto">
      {/* Back button */}
      <button
        onClick={() => navigate('/projects')}
        className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeftIcon className="w-4 h-4 mr-1" />
        返回项目列表
      </button>

      {/* Header */}
      <div className="bg-card rounded-xl border border-border p-6">
        <div className="flex items-start justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-foreground">{project.name}</h1>
            {project.description && (
              <p className="text-sm text-muted-foreground mt-1">{project.description}</p>
            )}
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <Button variant="secondary" onClick={() => navigate(`/projects/${id}/edit`)}>
              编辑
            </Button>
            <Button variant="danger" onClick={() => setConfirmDeleteProject(true)}>
              删除
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
          {project.localDirectory && (
            <div className="flex items-center space-x-1">
              <MapPinIcon className="w-4 h-4" />
              <span>{project.localDirectory}</span>
            </div>
          )}
          {project.externalLink && (
            <button
              onClick={handleExternalLinkClick}
              className="flex items-center space-x-1 text-primary hover:underline"
              title={`打开外部链接: ${project.externalLink}`}
            >
              <ArrowTopRightOnSquareIcon className="w-4 h-4" />
              <span>外部链接</span>
            </button>
          )}
          <div className="flex items-center space-x-1">
            <UserGroupIcon className="w-4 h-4" />
            <span>{members?.memberIds?.length ?? project.memberIds?.length ?? 0} 位成员</span>
          </div>
          <div className="flex items-center space-x-1">
            <CommandLineIcon className="w-4 h-4" />
            <span>{projectAgents?.length || 0} 个 Agent</span>
          </div>
          <div className="flex items-center space-x-1">
            <KeyIcon className="w-4 h-4" />
            <span>{apiKeys?.length || 0} 个 API Key</span>
          </div>
          {project.isActive ? (
            <Badge variant="success">活跃</Badge>
          ) : (
            <Badge variant="neutral">已禁用</Badge>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 bg-muted rounded-lg p-1">
        {([
          ['info', '基本信息'],
          ['agents', `Agents (${projectAgents?.length || 0})`],
          ['members', `成员 (${members?.memberIds?.length ?? 0})`],
          ['api-keys', `API Keys (${apiKeys?.length || 0})`],
        ] as const).map(([tab, label]) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
              activeTab === tab
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab: Info */}
      {activeTab === 'info' && (
        <div className="bg-card rounded-xl border border-border p-6">
          <h3 className="text-lg font-semibold text-foreground mb-4">项目信息</h3>
          <dl className="grid grid-cols-1 gap-4">
            <div>
              <dt className="text-sm text-muted-foreground">项目名称</dt>
              <dd className="text-sm text-foreground mt-1">{project.name}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Slug（项目目录名）</dt>
              <dd className="text-sm text-foreground mt-1 font-mono">
                {project.slug || '—（未设置，按名称自动生成）'}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">描述</dt>
              <dd className="text-sm text-foreground mt-1">{project.description || '—'}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">本地目录</dt>
              <dd className="text-sm text-foreground mt-1 font-mono">{project.localDirectory || '—'}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">外部链接</dt>
              <dd className="text-sm text-foreground mt-1">
                {project.externalLink ? (
                  <button
                    onClick={handleExternalLinkClick}
                    className="text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
                    {project.externalLink}
                  </button>
                ) : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">管理员</dt>
              <dd className="text-sm text-foreground mt-1">
                {project.adminIds?.length > 0
                  ? project.adminIds.map((adminId) => employeeNameMap.get(adminId) || adminId).join(', ')
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">创建时间</dt>
              <dd className="text-sm text-foreground mt-1">
                {project.createdAt ? new Date(project.createdAt).toLocaleString('zh-CN') : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">更新时间</dt>
              <dd className="text-sm text-foreground mt-1">
                {project.updatedAt ? new Date(project.updatedAt).toLocaleString('zh-CN') : '—'}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Tab: Agents */}
      {activeTab === 'agents' && (
        <div className="bg-card rounded-xl border border-border p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-foreground">项目 Agents</h3>
            <Button variant="primary" onClick={() => setShowAddAgent(true)}>
              <PlusIcon className="w-4 h-4 mr-1" />
              添加 Agent
            </Button>
          </div>

          <p className="text-sm text-muted-foreground mb-4">
            将 Agent 分配到项目后，Agent 将归属于此项目空间。移除后 Agent 变为全局 Agent。
          </p>

          {loadingAgents ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
          ) : !projectAgents || projectAgents.length === 0 ? (
            <div className="text-center py-8">
              <CommandLineIcon className="w-12 h-12 mx-auto text-muted-foreground/40" />
              <p className="mt-2 text-sm text-muted-foreground">暂无 Agent，点击右上角「添加 Agent」分配</p>
            </div>
          ) : (
            <div className="space-y-3">
              {projectAgents.map((agent: Agent) => (
                <div
                  key={agent.id}
                  className="flex items-center justify-between p-4 rounded-lg border border-border bg-muted/50"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-9 h-9 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
                      <CommandLineIcon className="w-5 h-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center space-x-2">
                        <span className="font-medium text-sm text-foreground truncate">{agent.name}</span>
                        {agent.isActive ? (
                          <Badge variant="success">活跃</Badge>
                        ) : (
                          <Badge variant="neutral">禁用</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {resolveAgentRoleDisplayName(agent.roleId, roleMap)} · {agent.model?.name || '—'}
                      </p>
                      <div className="flex items-center space-x-2 mt-1">
                        <Badge variant={agent.projectRole === 'manager' ? 'warning' : 'neutral'}>
                          {agent.projectRole === 'manager' ? '管理' : '成员'}
                        </Badge>
                        <button
                          onClick={() =>
                            setRoleMutation.mutate({
                              agentId: agent.id,
                              projectRole: agent.projectRole === 'manager' ? 'member' : 'manager',
                            })
                          }
                          disabled={setRoleMutation.isLoading}
                          className="text-xs text-primary hover:underline disabled:opacity-50"
                        >
                          {agent.projectRole === 'manager' ? '设为成员' : '设为管理'}
                        </button>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setPendingRemoveAgent(agent)}
                    className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-destructive/10 shrink-0"
                    title="移除"
                    aria-label={`移除 Agent ${agent.name}`}
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Members */}
      {activeTab === 'members' && (
        <div className="bg-card rounded-xl border border-border p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-foreground">项目成员</h3>
            <Button variant="primary" onClick={() => setShowAddMember(true)}>
              <PlusIcon className="w-4 h-4 mr-1" />
              添加成员
            </Button>
          </div>

          <p className="text-sm text-muted-foreground mb-4">
            管理员是成员中的管理子集；项目专属 bot 只能被本项目成员认领。
          </p>

          {!members || members.memberIds.length === 0 ? (
            <div className="text-center py-8">
              <UserGroupIcon className="w-12 h-12 mx-auto text-muted-foreground/40" />
              <p className="mt-2 text-sm text-muted-foreground">暂无成员，点击右上角「添加成员」</p>
            </div>
          ) : (
            <div className="space-y-2">
              {members.memberIds.map((memberId: string) => {
                const isAdmin = adminIdSet.has(memberId);
                return (
                  <div
                    key={memberId}
                    className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/50"
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <div className="w-8 h-8 bg-muted rounded-full flex items-center justify-center shrink-0">
                        <UserGroupIcon className="w-4 h-4 text-muted-foreground" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-medium text-sm text-foreground truncate">
                          {employeeNameMap.get(memberId) || memberId}
                        </span>
                        <span className="ml-2 text-xs text-muted-foreground font-mono">{memberId}</span>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2 shrink-0">
                      <Badge variant={isAdmin ? 'warning' : 'neutral'}>
                        {isAdmin ? '管理员' : '成员'}
                      </Badge>
                      <button
                        onClick={() =>
                          setPendingRemoveMember({
                            id: memberId,
                            name: employeeNameMap.get(memberId) || memberId,
                          })
                        }
                        className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-destructive/10"
                        title="移除成员"
                        aria-label={`移除成员 ${memberId}`}
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab: API Keys */}
      {activeTab === 'api-keys' && (
        <div className="bg-card rounded-xl border border-border p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-foreground">API Keys</h3>
            <Button variant="primary" onClick={() => setShowCreateKey(true)}>
              <PlusIcon className="w-4 h-4 mr-1" />
              生成 Key
            </Button>
          </div>

          <p className="text-sm text-muted-foreground mb-4">
            API Key 用于外部系统访问此项目的 Agent 能力。Key 仅在创建时显示一次，请妥善保管。
          </p>

          {loadingApiKeys ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
          ) : !apiKeys || apiKeys.length === 0 ? (
            <div className="text-center py-8">
              <KeyIcon className="w-12 h-12 mx-auto text-muted-foreground/40" />
              <p className="mt-2 text-sm text-muted-foreground">暂无 API Key，点击右上角「生成 Key」创建</p>
            </div>
          ) : (
            <div className="space-y-3">
              {apiKeys.map((key: ProjectApiKey) => (
                <div
                  key={key.id}
                  className={`flex items-center justify-between p-4 rounded-lg border ${
                    key.isActive
                      ? 'border-border bg-muted/50'
                      : 'border-border bg-muted/30 opacity-60'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-2">
                      <KeyIcon className="w-4 h-4 text-muted-foreground" />
                      <span className="font-medium text-sm text-foreground">{key.name}</span>
                      {key.isActive ? (
                        <Badge variant="success">有效</Badge>
                      ) : (
                        <Badge variant="error">已撤销</Badge>
                      )}
                    </div>
                    <div className="mt-1 flex items-center space-x-4 text-xs text-muted-foreground">
                      <code className="font-mono bg-muted px-2 py-0.5 rounded">{key.keyPrefix}</code>
                      {key.agentIds?.length > 0 && (
                        <span>{key.agentIds.length} 个 Agent 可访问</span>
                      )}
                      {key.lastUsedAt && (
                        <span>最近使用: {new Date(key.lastUsedAt).toLocaleDateString('zh-CN')}</span>
                      )}
                    </div>
                  </div>
                  {key.isActive && (
                    <button
                      onClick={() => setPendingRevokeKey(key)}
                      className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-destructive/10 ml-2 shrink-0"
                      title="撤销"
                      aria-label={`撤销 API Key ${key.name}`}
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Agent Modal */}
      {showAddAgent && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          onClick={() => setShowAddAgent(false)}
        >
          <div
            className="bg-card rounded-xl shadow-xl w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-foreground mb-4">添加 Agent 到项目</h3>

            <div className="mb-4">
              <Input
                type="text"
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                placeholder="搜索 Agent..."
                autoFocus
              />
            </div>

            <div className="max-h-64 overflow-y-auto space-y-2">
              {loadingAllAgents ? (
                <div className="flex justify-center py-4">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                </div>
              ) : availableAgents.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  {agentSearch ? '未找到匹配的 Agent' : '没有可添加的 Agent'}
                </p>
              ) : (
                availableAgents.map((agent: Agent) => (
                  <button
                    key={agent.id}
                    onClick={() => assignAgentMutation.mutate(agent.id)}
                    disabled={assignAgentMutation.isLoading}
                    className="w-full flex items-center space-x-3 p-3 rounded-lg hover:bg-muted transition-colors text-left disabled:opacity-50"
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        agent.isActive ? 'bg-primary/10' : 'bg-muted'
                      }`}
                    >
                      <CommandLineIcon
                        className={`w-4 h-4 ${agent.isActive ? 'text-primary' : 'text-muted-foreground'}`}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center space-x-2">
                        <p className="text-sm font-medium text-foreground truncate">{agent.name}</p>
                        {!agent.isActive && (
                          <span className="text-xs text-muted-foreground">(已禁用)</span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        {resolveAgentRoleDisplayName(agent.roleId, roleMap)}
                      </p>
                    </div>
                    <PlusIcon className="w-4 h-4 text-muted-foreground" />
                  </button>
                ))
              )}
            </div>

            <div className="flex justify-end mt-4">
              <Button variant="secondary" onClick={() => setShowAddAgent(false)}>
                取消
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Add Member Modal */}
      {showAddMember && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          onClick={() => setShowAddMember(false)}
        >
          <div
            className="bg-card rounded-xl shadow-xl w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-foreground mb-4">添加项目成员</h3>

            <div className="mb-4">
              <Input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="搜索员工（姓名/邮箱）..."
                autoFocus
              />
            </div>

            <div className="max-h-64 overflow-y-auto space-y-2">
              {availableMembers.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  {memberSearch ? '未找到匹配的员工' : '没有可添加的员工'}
                </p>
              ) : (
                availableMembers.map((emp: any) => (
                  <button
                    key={emp.id}
                    onClick={() => addMemberMutation.mutate(emp.id)}
                    disabled={addMemberMutation.isLoading}
                    className="w-full flex items-center space-x-3 p-3 rounded-lg hover:bg-muted transition-colors text-left disabled:opacity-50"
                  >
                    <div className="w-8 h-8 bg-muted rounded-full flex items-center justify-center flex-shrink-0">
                      <UserGroupIcon className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {emp.name || emp.email || emp.id}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {emp.email || emp.id}
                      </p>
                    </div>
                    <PlusIcon className="w-4 h-4 text-muted-foreground" />
                  </button>
                ))
              )}
            </div>

            <div className="flex justify-end mt-4">
              <Button variant="secondary" onClick={() => setShowAddMember(false)}>
                取消
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Create API Key Modal */}
      {showCreateKey && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          onClick={handleCloseCreateKey}
        >
          <div
            className="bg-card rounded-xl shadow-xl w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-foreground mb-4">
              {newKeyRaw ? 'API Key 已生成' : '生成新的 API Key'}
            </h3>

            {!newKeyRaw ? (
              <>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-foreground mb-1">
                    Key 名称 <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="text"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="例如：外部系统A"
                    autoFocus
                  />
                </div>
                <div className="flex justify-end space-x-3">
                  <Button variant="secondary" onClick={handleCloseCreateKey}>
                    取消
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => createKeyMutation.mutate()}
                    disabled={!newKeyName.trim()}
                    loading={createKeyMutation.isLoading}
                  >
                    生成
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="bg-warning/10 border border-warning/30 rounded-lg p-3 mb-4">
                  <p className="text-sm text-warning">
                    ⚠️ 此 Key 仅显示一次，请立即复制保存。关闭后无法再次查看。
                  </p>
                </div>
                <div className="flex items-center space-x-2 mb-4">
                  <code className="flex-1 bg-muted px-3 py-2 rounded-lg text-sm font-mono text-foreground break-all">
                    {newKeyRaw}
                  </code>
                  <button
                    onClick={handleCopyKey}
                    className="p-2 text-muted-foreground hover:text-primary rounded-lg hover:bg-muted transition-colors"
                    title="复制"
                    aria-label="复制 API Key"
                  >
                    {copyFeedback ? (
                      <CheckIcon className="w-5 h-5 text-success" />
                    ) : (
                      <ClipboardIcon className="w-5 h-5" />
                    )}
                  </button>
                </div>
                <div className="flex justify-end">
                  <Button variant="primary" onClick={handleCloseCreateKey}>
                    完成
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteProject}
        onClose={() => setConfirmDeleteProject(false)}
        onConfirm={() => deleteMutation.mutate(id!)}
        title="删除项目"
        description={
          <>
            确定要删除项目 <span className="font-medium text-foreground">「{project.name}」</span> 吗？
            此操作不可撤销。
          </>
        }
        confirmText="删除"
        variant="danger"
        loading={deleteMutation.isLoading}
      />

      <ConfirmDialog
        open={!!pendingRemoveAgent}
        onClose={() => setPendingRemoveAgent(null)}
        onConfirm={() => pendingRemoveAgent && removeAgentMutation.mutate(pendingRemoveAgent.id)}
        title="移除 Agent"
        description={
          <>
            确定要从项目中移除 <span className="font-medium text-foreground">「{pendingRemoveAgent?.name}」</span> 吗？
            移除后 Agent 变为全局 Agent。
          </>
        }
        confirmText="移除"
        variant="danger"
        loading={removeAgentMutation.isLoading}
      />

      <ConfirmDialog
        open={!!pendingRemoveMember}
        onClose={() => setPendingRemoveMember(null)}
        onConfirm={() => pendingRemoveMember && removeMemberMutation.mutate(pendingRemoveMember.id)}
        title="移除成员"
        description={
          <>
            确定要从项目中移除成员 <span className="font-medium text-foreground">「{pendingRemoveMember?.name}」</span> 吗？
          </>
        }
        confirmText="移除"
        variant="danger"
        loading={removeMemberMutation.isLoading}
      />

      <ConfirmDialog
        open={!!pendingRevokeKey}
        onClose={() => setPendingRevokeKey(null)}
        onConfirm={() => pendingRevokeKey && revokeKeyMutation.mutate(pendingRevokeKey.id)}
        title="撤销 API Key"
        description={
          <>
            确定要撤销 API Key <span className="font-medium text-foreground">「{pendingRevokeKey?.name}」</span> 吗？
            撤销后不可恢复。
          </>
        }
        confirmText="撤销"
        variant="danger"
        loading={revokeKeyMutation.isLoading}
      />

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};

export default ProjectDetail;
