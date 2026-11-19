import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  CheckIcon,
  EyeIcon,
  PlusIcon,
  TrashIcon,
  WrenchScrewdriverIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { skillService, SkillPagedResponse } from '../services/skillService';
import { agentService } from '../services/agentService';
import { promptRegistryService } from '../services/promptRegistryService';
import projectService from '../services/projectService';
import { Project, Skill } from '../types';
import { Button } from '../components/ui/Button';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';

const statusOptions: Array<Skill['status']> = ['active', 'experimental', 'deprecated', 'disabled', 'candidate'];
const skillCategoryOptions = ['meeting', 'plan', 'discussion', 'general'] as const;

const statusLabelMap: Record<Skill['status'], string> = {
  active: '启用',
  experimental: '实验',
  deprecated: '弃用',
  disabled: '停用',
  candidate: '待审核',
};

const statusBadgeVariant: Record<Skill['status'], BadgeVariant> = {
  active: 'success',
  experimental: 'warning',
  deprecated: 'neutral',
  disabled: 'error',
  candidate: 'info',
};

const categoryLabelMap: Record<string, string> = {
  meeting: '会议',
  plan: '计划',
  discussion: '讨论',
  general: '通用',
};

const normalizeCategory = (category: string | undefined | null): string => {
  const normalized = String(category || '').trim();
  if (!normalized) return 'general';
  return categoryLabelMap[normalized] ? normalized : 'general';
};

const formatCategory = (category: string): string => {
  return categoryLabelMap[category] || category || '未分类';
};

const sortOptions = [
  { value: 'updatedAt:desc', label: '更新时间（新→旧）' },
  { value: 'updatedAt:asc', label: '更新时间（旧→新）' },
  { value: 'name:asc', label: '名称 A→Z' },
  { value: 'name:desc', label: '名称 Z→A' },
  { value: 'category:asc', label: '分类 A→Z' },
] as const;

type SortField = 'updatedAt' | 'name' | 'category';
type SortOrder = 'asc' | 'desc';

interface SkillFormPayload {
  name: string;
  description: string;
  category: string;
  tags: string[];
  projectId?: string;
  status: Skill['status'];
  content: string;
  metadata?: Record<string, any>;
}

const patchSkillInCache = (cached: SkillPagedResponse | Skill[] | undefined, skillId: string, updates: Partial<Skill>): any => {
  if (!cached) return cached;
  if (Array.isArray(cached)) {
    return cached.map((item) => (item.id === skillId ? { ...item, ...updates } : item));
  }
  if (!Array.isArray((cached as SkillPagedResponse).items)) return cached;
  return {
    ...cached,
    items: (cached as SkillPagedResponse).items.map((item) => (item.id === skillId ? { ...item, ...updates } : item)),
  };
};

const Skills: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast, showToast, clearToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || '');
  const [categoryFilter, setCategoryFilter] = useState<string>(searchParams.get('category') || '');
  const [projectFilter, setProjectFilter] = useState<string>(searchParams.get('projectId') || '');
  const [searchKeyword, setSearchKeyword] = useState(searchParams.get('search') || '');
  const [debouncedSearchKeyword, setDebouncedSearchKeyword] = useState('');
  const [sortValue, setSortValue] = useState<string>('updatedAt:desc');
  const [currentPage, setCurrentPage] = useState(() => {
    const page = Number(searchParams.get('page') || '1');
    return Number.isFinite(page) && page > 0 ? page : 1;
  });
  const [pageSize, setPageSize] = useState(() => {
    const size = Number(searchParams.get('pageSize') || '10');
    return [10, 20, 50].includes(size) ? size : 10;
  });
  const [activeSkillId, setActiveSkillId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'detail' | 'binding'>('detail');
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Skill | null>(null);
  const [lifecycleAction, setLifecycleAction] = useState<{ skill: Skill; action: 'promote' | 'reject' | 'deprecate' } | null>(null);

  const sort = useMemo(() => {
    const [field, order] = sortValue.split(':') as [SortField, SortOrder];
    return { field, order };
  }, [sortValue]);

  const { data: agents = [] } = useQuery('agents', () => agentService.getAgents());
  const { data: projects = [] } = useQuery('projects', () => projectService.getProjects());
  const { data: allSkillAgents = {} } = useQuery('all-skill-agents', () => skillService.getAllSkillAgents());

  const { data: skillsPagedRaw, isLoading: skillsLoading, isError: skillsError, error: skillsErrorDetail, refetch: refetchSkills } = useQuery(
    ['skills-paged', statusFilter, categoryFilter, projectFilter, debouncedSearchKeyword, currentPage, pageSize, sort.field, sort.order],
    () => skillService.getSkillsPaged({
      status: statusFilter || undefined,
      category: categoryFilter || undefined,
      projectId: projectFilter || undefined,
      search: debouncedSearchKeyword || undefined,
      sort: sort.field,
      order: sort.order,
      page: currentPage,
      pageSize,
    }),
    { keepPreviousData: true },
  );

  const normalizedSkillsPaged = useMemo(() => {
    if (Array.isArray(skillsPagedRaw)) {
      return { items: skillsPagedRaw, total: skillsPagedRaw.length, page: currentPage, pageSize, totalPages: Math.max(1, Math.ceil(skillsPagedRaw.length / pageSize)) };
    }
    return skillsPagedRaw;
  }, [skillsPagedRaw, currentPage, pageSize]);

  const skills: Skill[] = (normalizedSkillsPaged?.items || []) as Skill[];
  const total = normalizedSkillsPaged?.total || 0;
  const totalPages = normalizedSkillsPaged?.totalPages || 1;
  const hasActiveSkillFilters = Boolean(statusFilter || categoryFilter || projectFilter || searchKeyword.trim());

  const { data: activeSkillDetail, isFetching: activeSkillLoading } = useQuery(
    ['skill-detail', activeSkillId],
    () => skillService.getSkillById(activeSkillId as string, { includeContent: true, includeMetadata: true }),
    { enabled: !!activeSkillId },
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearchKeyword(searchKeyword.trim().toLowerCase()), 250);
    return () => window.clearTimeout(timer);
  }, [searchKeyword]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, categoryFilter, projectFilter, debouncedSearchKeyword, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (categoryFilter) params.set('category', categoryFilter);
    if (projectFilter) params.set('projectId', projectFilter);
    if (searchKeyword.trim()) params.set('search', searchKeyword.trim());
    if (currentPage > 1) params.set('page', String(currentPage));
    if (pageSize !== 10) params.set('pageSize', String(pageSize));
    const next = params.toString();
    if (next !== searchParams.toString()) setSearchParams(params, { replace: true });
  }, [statusFilter, categoryFilter, projectFilter, searchKeyword, currentPage, pageSize, searchParams, setSearchParams]);

  const createSkillMutation = useMutation(skillService.createSkill, {
    onSuccess: () => {
      queryClient.invalidateQueries('skills-paged');
      queryClient.invalidateQueries('skills-all');
      setIsCreateOpen(false);
      showToast('success', 'Skill 创建成功');
    },
    onError: (error) => {
      const message = (error as any)?.response?.data?.message || (error as Error).message || '创建失败，请稍后重试';
      showToast('error', message);
    },
  });

  const updateSkillMutation = useMutation(
    ({ id, updates }: { id: string; updates: Partial<Skill> }) => skillService.updateSkill(id, updates),
    {
      onMutate: async ({ id, updates }) => {
        await queryClient.cancelQueries('skills-paged');
        await queryClient.cancelQueries(['skill-detail', id]);
        const pagedSnapshots = queryClient.getQueriesData<any>('skills-paged');
        const detailSnapshot = queryClient.getQueryData<Skill>(['skill-detail', id]);
        pagedSnapshots.forEach(([queryKey, cached]) => {
          queryClient.setQueryData(queryKey, patchSkillInCache(cached, id, updates));
        });
        queryClient.setQueryData(['skill-detail', id], detailSnapshot ? { ...detailSnapshot, ...updates } : detailSnapshot);
        return { pagedSnapshots, detailSnapshot };
      },
      onError: (_error, _variables, context) => {
        context?.pagedSnapshots.forEach(([queryKey, snapshot]: [any, any]) => queryClient.setQueryData(queryKey, snapshot));
        queryClient.setQueryData(['skill-detail', _variables.id], context?.detailSnapshot);
      },
      onSettled: (_result, _error, variables) => {
        queryClient.invalidateQueries('skills-paged');
        queryClient.invalidateQueries(['skill-detail', variables.id]);
      },
    },
  );

  const deleteSkillMutation = useMutation(skillService.deleteSkill, {
    onSuccess: () => {
      queryClient.invalidateQueries('skills-paged');
      queryClient.invalidateQueries('skills-all');
      if (activeSkillId) setActiveSkillId(null);
      showToast('success', 'Skill 已删除');
    },
    onError: (error) => {
      const message = (error as any)?.response?.data?.message || (error as Error).message || '删除失败，请稍后重试';
      showToast('error', message);
    },
  });

  const assignSkillMutation = useMutation(skillService.assignSkillToAgent, {
    onError: (error) => {
      const message = (error as any)?.response?.data?.message || (error as Error).message || '绑定保存失败，请稍后重试';
      showToast('error', message);
    },
  });

  const syncDocsMutation = useMutation(skillService.syncDocs, {
    onSuccess: (result) => {
      showToast('success', `同步完成：扫描 ${result.scanned}，新增 ${result.inserted}，更新 ${result.updated}，跳过 ${result.skipped}，失败 ${result.failed}`);
      queryClient.invalidateQueries('skills-paged');
      queryClient.invalidateQueries('skills-all');
    },
    onError: (error) => {
      const message = (error as any)?.response?.data?.message || (error as Error).message || '同步失败，请稍后重试';
      showToast('error', message);
    },
  });

  const reviewSkillMutation = useMutation(
    ({ skillId, action }: { skillId: string; action: 'promote' | 'reject' }) => skillService.reviewSkill(skillId, action),
    {
      onSuccess: (_result, variables) => {
        queryClient.invalidateQueries('skills-paged');
        queryClient.invalidateQueries(['skill-detail', variables.skillId]);
        showToast('success', variables.action === 'promote' ? '已审核通过' : '已驳回');
        setLifecycleAction(null);
      },
      onError: (error) => {
        const message = (error as any)?.response?.data?.message || (error as Error).message || '审核失败，请稍后重试';
        showToast('error', message);
        setLifecycleAction(null);
      },
    },
  );

  const deprecateSkillMutation = useMutation(
    (skillId: string) => skillService.deprecateSkill(skillId),
    {
      onSuccess: (_result, skillId) => {
        queryClient.invalidateQueries('skills-paged');
        queryClient.invalidateQueries(['skill-detail', skillId]);
        showToast('success', '已弃用');
        setLifecycleAction(null);
      },
      onError: (error) => {
        const message = (error as any)?.response?.data?.message || (error as Error).message || '弃用失败，请稍后重试';
        showToast('error', message);
        setLifecycleAction(null);
      },
    },
  );

  const resetSkillFilters = () => {
    setStatusFilter('');
    setCategoryFilter('');
    setProjectFilter('');
    setSearchKeyword('');
    setCurrentPage(1);
    setPageSize(10);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    deleteSkillMutation.mutate(deleteTarget.id);
    setDeleteTarget(null);
  };

  const confirmLifecycle = () => {
    if (!lifecycleAction) return;
    if (lifecycleAction.action === 'deprecate') {
      deprecateSkillMutation.mutate(lifecycleAction.skill.id);
    } else {
      reviewSkillMutation.mutate({ skillId: lifecycleAction.skill.id, action: lifecycleAction.action });
    }
  };

  const lifecycleConfirmTitle = lifecycleAction?.action === 'promote'
    ? '审核通过'
    : lifecycleAction?.action === 'reject'
      ? '驳回 Skill'
      : '弃用 Skill';

  return (
    <div className="space-y-6">
      {toast && <Toast toast={toast} onClose={clearToast} />}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Skill 管理</h1>
          <p className="mt-1 text-sm text-muted-foreground">管理技能库、Agent 绑定与文档同步</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => syncDocsMutation.mutate()} loading={syncDocsMutation.isLoading}>
            <ArrowPathIcon className="h-4 w-4" />
            同步文档
          </Button>
          <Button variant="primary" onClick={() => setIsCreateOpen(true)}>
            <PlusIcon className="h-4 w-4" />
            新增 Skill
          </Button>
        </div>
      </div>

      <section className="rounded-lg bg-card p-5 border border-border shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WrenchScrewdriverIcon className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-medium text-foreground">技能库</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground"
              placeholder="搜索 name/description/tags"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground"
            >
              <option value="">全部状态</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>{statusLabelMap[status]}</option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground"
            >
              <option value="">全部分类</option>
              {skillCategoryOptions.map((category) => (
                <option key={category} value={category}>{formatCategory(category)}</option>
              ))}
            </select>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground"
            >
              <option value="">全部项目</option>
              <option value="global">全局</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>{project.name}</option>
              ))}
            </select>
            <select
              value={sortValue}
              onChange={(e) => setSortValue(e.target.value)}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground"
            >
              <option value={10}>每页 10 条</option>
              <option value={20}>每页 20 条</option>
              <option value={50}>每页 50 条</option>
            </select>
          </div>
        </div>

        <div className="mb-3 text-xs text-muted-foreground">共 {total} 条</div>

        {skillsError ? (
          <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
            <span>技能列表加载失败：{(skillsErrorDetail as any)?.response?.data?.message || (skillsErrorDetail as Error)?.message || 'Unknown error'}</span>
            <Button variant="secondary" onClick={() => refetchSkills()}>重试</Button>
          </div>
        ) : skillsLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">加载技能中...</div>
        ) : total === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            {hasActiveSkillFilters ? '未找到匹配的技能记录。' : '暂无数据，点击右上角「新增 Skill」。'}
            {hasActiveSkillFilters && (
              <div className="mt-3">
                <Button variant="secondary" onClick={resetSkillFilters}>清空筛选条件</Button>
              </div>
            )}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-3 font-medium">名称</th>
                <th className="py-2 pr-3 font-medium">分类</th>
                <th className="py-2 pr-3 font-medium">项目</th>
                <th className="py-2 pr-3 font-medium">状态</th>
                <th className="py-2 pr-3 font-medium">归属 Agent</th>
                <th className="py-2 pr-3 font-medium">更新时间</th>
                <th className="py-2 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {skills.map((skill) => (
                <tr key={skill.id} className="border-b last:border-0">
                  <td className="py-2.5 pr-3">
                    <button
                      onClick={() => { setActiveSkillId(skill.id); setActiveTab('detail'); }}
                      className="font-medium text-foreground hover:text-primary"
                    >
                      {skill.name}
                    </button>
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge variant="neutral">{formatCategory(skill.category)}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 text-muted-foreground">
                    {skill.projectId ? (projects.find((p) => p.id === skill.projectId)?.name || skill.projectId) : '全局'}
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge variant={statusBadgeVariant[skill.status] || 'neutral'}>{statusLabelMap[skill.status] || skill.status}</Badge>
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="flex flex-wrap gap-1">
                      {(allSkillAgents[skill.id] || []).slice(0, 3).map((bound) => (
                        <span key={bound.agentId} className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{bound.agentName}</span>
                      ))}
                      {allSkillAgents[skill.id] && allSkillAgents[skill.id].length > 3 && (
                        <span className="text-xs text-muted-foreground">+{allSkillAgents[skill.id].length - 3}</span>
                      )}
                      {(!allSkillAgents[skill.id] || allSkillAgents[skill.id].length === 0) && <span className="text-xs text-muted-foreground">—</span>}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 text-muted-foreground">
                    {skill.updatedAt ? new Date(skill.updatedAt).toLocaleString('zh-CN') : '—'}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => { setActiveSkillId(skill.id); setActiveTab('detail'); }}
                        className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-muted"
                        title="查看 / 编辑"
                        aria-label="查看 / 编辑"
                      >
                        <EyeIcon className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(skill)}
                        className="rounded-md border border-border p-1.5 text-destructive hover:bg-destructive/10"
                        title="删除"
                        aria-label="删除"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {!skillsLoading && total > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">第 {currentPage}/{totalPages} 页</p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setCurrentPage(1)} disabled={currentPage === 1}>首页</Button>
              <Button variant="secondary" size="sm" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage === 1}>上一页</Button>
              <Button variant="secondary" size="sm" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}>下一页</Button>
              <Button variant="secondary" size="sm" onClick={() => setCurrentPage(totalPages)} disabled={currentPage === totalPages}>末页</Button>
            </div>
          </div>
        )}
      </section>

      <SkillDetailDrawer
        open={!!activeSkillId}
        skill={activeSkillDetail || null}
        loading={activeSkillLoading}
        agents={agents}
        projects={projects}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        skillAgentsData={activeSkillId && allSkillAgents[activeSkillId] ? allSkillAgents[activeSkillId] : []}
        saving={updateSkillMutation.isLoading}
        bindingSaving={assignSkillMutation.isLoading}
        onClose={() => setActiveSkillId(null)}
        onSave={async (updates) => {
          if (!activeSkillId) return;
          await updateSkillMutation.mutateAsync({ id: activeSkillId, updates });
        }}
        onLifecycle={(action) => {
          if (!activeSkillDetail) return;
          setLifecycleAction({ skill: activeSkillDetail, action });
        }}
        onSaveBinding={async ({ skillId, selectedAgentIds, initialAgentIds }) => {
          const selectedSet = new Set(selectedAgentIds);
          const initialSet = new Set(initialAgentIds);
          const toBind = selectedAgentIds.filter((agentId) => !initialSet.has(agentId));
          const toUnbind = initialAgentIds.filter((agentId) => !selectedSet.has(agentId));
          if (toBind.length === 0 && toUnbind.length === 0) return { bound: 0, unbound: 0 };
          await Promise.all([
            ...toBind.map((agentId) => assignSkillMutation.mutateAsync({ agentId, skillId })),
            ...toUnbind.map((agentId) => assignSkillMutation.mutateAsync({ agentId, skillId, enabled: false })),
          ]);
          queryClient.invalidateQueries('all-skill-agents');
          return { bound: toBind.length, unbound: toUnbind.length };
        }}
      />

      <SkillCreateWizard
        open={isCreateOpen}
        loading={createSkillMutation.isLoading}
        projects={projects}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={(payload) => createSkillMutation.mutate(payload)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="删除 Skill"
        description={`确认删除 skill「${deleteTarget?.name}」吗？此操作不可撤销。`}
        confirmText="删除"
        variant="danger"
        loading={deleteSkillMutation.isLoading}
      />

      <ConfirmDialog
        open={!!lifecycleAction}
        onClose={() => setLifecycleAction(null)}
        onConfirm={confirmLifecycle}
        title={lifecycleConfirmTitle}
        description={
          lifecycleAction?.action === 'promote'
            ? `确认审核通过 skill「${lifecycleAction?.skill.name}」？通过后将启用。`
            : lifecycleAction?.action === 'reject'
              ? `确认驳回 skill「${lifecycleAction?.skill.name}」？驳回后将弃用。`
              : `确认弃用 skill「${lifecycleAction?.skill.name}」？弃用后不再注入 Agent。`
        }
        confirmText={lifecycleAction?.action === 'promote' ? '通过' : lifecycleAction?.action === 'reject' ? '驳回' : '弃用'}
        variant={lifecycleAction?.action === 'promote' ? 'default' : 'danger'}
        loading={reviewSkillMutation.isLoading || deprecateSkillMutation.isLoading}
      />
    </div>
  );
};

const SkillDetailDrawer: React.FC<{
  open: boolean;
  skill: Skill | null;
  loading: boolean;
  agents: Array<{ id: string; name: string }>;
  projects: Project[];
  activeTab: 'detail' | 'binding';
  onChangeTab: (tab: 'detail' | 'binding') => void;
  skillAgentsData: Array<{ agentId: string; agentName: string }>;
  saving: boolean;
  bindingSaving: boolean;
  onClose: () => void;
  onSave: (updates: Partial<Skill>) => Promise<void>;
  onLifecycle: (action: 'promote' | 'reject' | 'deprecate') => void;
  onSaveBinding: (payload: { skillId: string; selectedAgentIds: string[]; initialAgentIds: string[] }) => Promise<{ bound: number; unbound: number }>;
}> = ({
  open, skill, loading, agents, projects, activeTab, onChangeTab, skillAgentsData, saving, bindingSaving, onClose, onSave, onLifecycle, onSaveBinding,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [saveError, setSaveError] = useState('');
  const [form, setForm] = useState<SkillFormPayload>({
    name: '', description: '', category: 'general', tags: [], status: 'active', content: '', metadata: {},
  });
  const [tagsText, setTagsText] = useState('');
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [submittingBinding, setSubmittingBinding] = useState(false);
  const [bindingError, setBindingError] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => closeButtonRef.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!skill) return;
    setForm({
      name: skill.name,
      description: skill.description,
      category: normalizeCategory(skill.category),
      tags: skill.tags || [],
      projectId: skill.projectId || '',
      status: skill.status,
      content: skill.content || '',
      metadata: skill.metadata || {},
    });
    setTagsText((skill.tags || []).join(','));
    setSaveError('');
  }, [skill?.id, skill]);

  useEffect(() => {
    if (!open || !skill) return;
    setSelectedAgentIds(skillAgentsData.map((item) => item.agentId));
  }, [open, skill?.id, skillAgentsData]);

  const initialAgentIds = useMemo(() => Array.from(new Set(skillAgentsData.map((item) => item.agentId))), [skillAgentsData]);
  const selectedAgentSet = useMemo(() => new Set(selectedAgentIds), [selectedAgentIds]);
  const allVisibleSelected = agents.length > 0 && agents.every((agent) => selectedAgentSet.has(agent.id));
  const hasBindingChanges = useMemo(() => {
    if (selectedAgentIds.length !== initialAgentIds.length) return true;
    return initialAgentIds.some((agentId) => !selectedAgentSet.has(agentId));
  }, [initialAgentIds, selectedAgentIds.length, selectedAgentSet]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Skill 详情抽屉">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="absolute right-0 top-0 h-full w-[80%] overflow-y-auto bg-card p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground">Skill 详情</h3>
          <button ref={closeButtonRef} onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="关闭详情抽屉">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex items-center gap-2 border-b border-border pb-3">
          <button onClick={() => onChangeTab('detail')} className={`rounded-md px-3 py-1.5 text-sm ${activeTab === 'detail' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'}`}>详情</button>
          <button onClick={() => onChangeTab('binding')} className={`rounded-md px-3 py-1.5 text-sm ${activeTab === 'binding' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'}`}>Agent 绑定</button>
        </div>

        {loading || !skill ? (
          <div className="py-12 text-center text-sm text-muted-foreground">加载详情中...</div>
        ) : activeTab === 'detail' ? (
          <div className="space-y-4">
            {saveError && <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{saveError}</p>}

            <div className="flex items-center justify-between rounded-md border border-border bg-muted px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">当前状态</span>
                <Badge variant={statusBadgeVariant[skill.status] || 'neutral'}>{statusLabelMap[skill.status] || skill.status}</Badge>
              </div>
              <div className="flex items-center gap-2">
                {skill.status === 'candidate' && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => onLifecycle('promote')}><CheckIcon className="h-4 w-4" />审核通过</Button>
                    <Button variant="danger" size="sm" onClick={() => onLifecycle('reject')}><XMarkIcon className="h-4 w-4" />驳回</Button>
                  </>
                )}
                {skill.status === 'active' && (
                  <Button variant="danger" size="sm" onClick={() => onLifecycle('deprecate')}><TrashIcon className="h-4 w-4" />弃用</Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="flex flex-col">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">正文 content</label>
                <textarea
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  className="min-h-[440px] w-full flex-1 rounded-md border border-border bg-card p-3 font-mono text-sm text-foreground"
                  placeholder="Markdown 正文"
                />
              </div>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">名称</label>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" placeholder="skill 名称" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">描述</label>
                  <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" rows={3} placeholder="描述" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">分类</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                    {skillCategoryOptions.map((category) => <option key={category} value={category}>{formatCategory(category)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">项目</label>
                  <select value={form.projectId || ''} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                    <option value="">全局</option>
                    {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">标签</label>
                  <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" placeholder="tags,逗号,分隔" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">状态</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Skill['status'] })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                    {statusOptions.map((status) => <option key={status} value={status}>{statusLabelMap[status]}</option>)}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                variant="primary"
                loading={saving}
                onClick={async () => {
                  if (!skill) return;
                  if (!form.name.trim() || !form.description.trim()) { setSaveError('名称和描述必填'); return; }
                  setSaveError('');
                  try {
                    await onSave({
                      name: form.name.trim(),
                      description: form.description.trim(),
                      category: normalizeCategory(form.category),
                      projectId: form.projectId || undefined,
                      status: form.status,
                      tags: tagsText.split(',').map((item) => item.trim()).filter(Boolean),
                      content: form.content,
                    });
                  } catch (error) {
                    const message = (error as any)?.response?.data?.message || (error as Error).message || '保存失败，请稍后重试';
                    setSaveError(message);
                  }
                }}
              >
                保存修改
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-2">
              <p className="text-sm text-foreground">已选择 {selectedAgentIds.length} / {agents.length} 个 Agent</p>
              <Button variant="secondary" size="sm" onClick={() => setSelectedAgentIds(allVisibleSelected ? [] : agents.map((agent) => agent.id))}>
                {allVisibleSelected ? '取消全选' : '全选当前列表'}
              </Button>
            </div>

            <div className="max-h-80 space-y-2 overflow-y-auto rounded-md border border-border p-2">
              {agents.map((agent) => (
                <label key={agent.id} className="flex cursor-pointer items-center justify-between rounded-md px-2 py-2 hover:bg-muted">
                  <span className="text-sm text-foreground">{agent.name}</span>
                  <input
                    type="checkbox"
                    checked={selectedAgentSet.has(agent.id)}
                    onChange={(event) => {
                      setSelectedAgentIds((prev) => {
                        const next = new Set(prev);
                        if (event.target.checked) next.add(agent.id); else next.delete(agent.id);
                        return Array.from(next);
                      });
                    }}
                    className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                  />
                </label>
              ))}
              {agents.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">暂无可选 Agent</p>}
            </div>

            {bindingError && <p className="text-sm text-destructive">{bindingError}</p>}

            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">全选仅作用于当前可见列表</p>
              <Button
                variant="primary"
                loading={bindingSaving || submittingBinding}
                disabled={!hasBindingChanges}
                onClick={async () => {
                  if (!skill) return;
                  try {
                    setSubmittingBinding(true);
                    setBindingError('');
                    const result = await onSaveBinding({ skillId: skill.id, selectedAgentIds, initialAgentIds });
                    if (result.bound === 0 && result.unbound === 0) { setBindingError('未检测到绑定变更'); return; }
                  } catch (error) {
                    setBindingError((error as any)?.response?.data?.message || (error as Error).message || '绑定保存失败，请稍后重试');
                  } finally {
                    setSubmittingBinding(false);
                  }
                }}
              >
                保存绑定
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

type CreateSource = 'file' | 'url' | 'prompt' | 'direct';

const SkillCreateWizard: React.FC<{
  open: boolean;
  loading: boolean;
  projects: Project[];
  onClose: () => void;
  onSubmit: (payload: SkillFormPayload & { name: string; description: string }) => void;
}> = ({ open, onClose, onSubmit, loading, projects }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [source, setSource] = useState<CreateSource>('file');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [sourceHash, setSourceHash] = useState<string | null>(null);
  const [importedFrom, setImportedFrom] = useState<Record<string, any> | null>(null);

  const [fileName, setFileName] = useState('');
  const [fileContent, setFileContent] = useState('');
  const [url, setUrl] = useState('');

  const [form, setForm] = useState<SkillFormPayload>({
    name: '', description: '', category: 'general', tags: [], status: 'active', content: '', metadata: {},
  });
  const [tagsText, setTagsText] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [scenes, setScenes] = useState<string[]>([]);
  const [sceneRoleMap, setSceneRoleMap] = useState<Record<string, string[]>>({});
  const [selectedScene, setSelectedScene] = useState('');
  const [selectedRole, setSelectedRole] = useState('');

  const { data: promptFilters } = useQuery('prompt-template-filters', () => promptRegistryService.listTemplateFilters(), { staleTime: 60_000, enabled: open });

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setSource('file');
    setParsing(false);
    setParseError('');
    setSourceHash(null);
    setImportedFrom(null);
    setFileName('');
    setFileContent('');
    setUrl('');
    setTagsText('');
    setForm({ name: '', description: '', category: 'general', tags: [], status: 'active', content: '', metadata: {} });
    setSelectedScene('');
    setSelectedRole('');
  }, [open]);

  useEffect(() => {
    if (!promptFilters) return;
    setScenes(Array.isArray(promptFilters.scenes) ? promptFilters.scenes : []);
    setSceneRoleMap(promptFilters.sceneRoleMap || {});
  }, [promptFilters]);

  if (!open) return null;

  const applyParsed = (parsed: { name?: string; description?: string; category?: string; tags?: string[]; projectId?: string; status?: Skill['status']; metadata?: Record<string, any>; content?: string; sourceHash: string }, sourceMeta: Record<string, any>) => {
    setForm((prev) => ({
      ...prev,
      name: parsed.name || prev.name,
      description: parsed.description || prev.description,
      category: parsed.category ? normalizeCategory(parsed.category) : prev.category,
      tags: parsed.tags || prev.tags,
      projectId: parsed.projectId || prev.projectId || '',
      status: parsed.status || 'active',
      content: parsed.content || prev.content,
      metadata: parsed.metadata || {},
    }));
    setTagsText((parsed.tags || []).join(','));
    setSourceHash(parsed.sourceHash);
    setImportedFrom(sourceMeta);
  };

  const runParse = async (input: { content?: string; url?: string }, sourceMeta: Record<string, any>) => {
    setParsing(true);
    setParseError('');
    try {
      const parsed = await skillService.parseSkillDoc(input);
      applyParsed(parsed, sourceMeta);
      setStep(2);
    } catch (error) {
      setParseError((error as any)?.response?.data?.message || (error as Error).message || '解析失败，请稍后重试');
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setFileContent(String(reader.result || ''));
    reader.onerror = () => setParseError('文件读取失败');
    reader.readAsText(file);
  };

  const handlePromptFetch = async () => {
    if (!selectedScene || !selectedRole) throw new Error('请先选择 scene 和 role');
    const templates = await promptRegistryService.listTemplates({ scene: selectedScene, role: selectedRole, status: 'published', limit: 1 });
    const templateId = String(templates?.[0]?._id || '').trim();
    if (!templateId) throw new Error('未找到可导入的已发布模板');
    const template = await promptRegistryService.getTemplateById(templateId);
    const content = String(template?.content || '').trim();
    if (!content) throw new Error('模板内容为空');
    return content;
  };

  const handleNext = async () => {
    setParseError('');
    if (source === 'direct') { setStep(2); return; }
    try {
      if (source === 'file') {
        await runParse({ content: fileContent }, { source: 'file', path: fileName });
      } else if (source === 'url') {
        await runParse({ url: url.trim() }, { source: 'url', url: url.trim() });
      } else if (source === 'prompt') {
        setParsing(true);
        const content = await handlePromptFetch();
        await runParse({ content }, { source: 'prompt', scene: selectedScene, role: selectedRole });
      }
    } catch (error) {
      setParseError((error as any)?.response?.data?.message || (error as Error).message || '解析失败');
    } finally {
      setParsing(false);
    }
  };

  const canProceed = source === 'direct'
    || (source === 'file' && fileName.length > 0)
    || (source === 'url' && url.trim().length > 0)
    || (source === 'prompt' && selectedScene.length > 0 && selectedRole.length > 0);

  const roleOptions = selectedScene ? (sceneRoleMap[selectedScene] || []) : [];

  const handleSubmit = () => {
    if (!form.name.trim() || !form.description.trim()) { setParseError('名称和描述必填'); return; }
    const metadata = {
      ...(form.metadata || {}),
      ...(importedFrom ? { importedFrom: { ...importedFrom, sourceHash, importedAt: new Date().toISOString() } } : {}),
    };
    onSubmit({
      ...form,
      name: form.name.trim(),
      description: form.description.trim(),
      category: normalizeCategory(form.category),
      projectId: form.projectId || undefined,
      tags: tagsText.split(',').map((item) => item.trim()).filter(Boolean),
      metadata,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="新增 Skill">
      <div className="flex h-[80%] w-[80%] max-w-[1400px] flex-col rounded-lg bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <h3 className="text-lg font-semibold text-foreground">新增 Skill</h3>
        <button onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="关闭">
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>

      {parseError && <p className="mx-6 mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{parseError}</p>}

      {step === 1 ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <p className="mb-3 text-sm font-medium text-foreground">第一步：选择数据编辑方式</p>
          <div className="max-w-2xl space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                { value: 'file', title: '本地文件', desc: '选择 .md 文件并解析 frontmatter' },
                { value: 'url', title: '文件 url', desc: '填写文件 url，后端拉取解析' },
                { value: 'prompt', title: 'prompt 库', desc: '从已发布 prompt 模板快照导入' },
                { value: 'direct', title: '直接编辑', desc: '空白表单手动填写' },
              ] as Array<{ value: CreateSource; title: string; desc: string }>).map((item) => (
                <button
                  key={item.value}
                  onClick={() => { setSource(item.value); setParseError(''); }}
                  className={`rounded-md border p-4 text-left ${source === item.value ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted'}`}
                >
                  <p className="font-medium text-foreground">{item.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.desc}</p>
                </button>
              ))}
            </div>

            {source === 'file' && (
              <div>
                <input ref={fileInputRef} type="file" accept=".md,.markdown" onChange={handleFileChange} className="hidden" />
                <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                  <ArrowDownTrayIcon className="h-4 w-4" />选择文件
                </Button>
                {fileName && <span className="ml-2 text-sm text-muted-foreground">{fileName}</span>}
              </div>
            )}
            {source === 'url' && (
              <input value={url} onChange={(e) => setUrl(e.target.value)} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" placeholder="https://.../skill.md" />
            )}
            {source === 'prompt' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select value={selectedScene} onChange={(e) => { setSelectedScene(e.target.value); setSelectedRole(''); }} className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                  <option value="">选择 scene...</option>
                  {scenes.map((scene) => <option key={scene} value={scene}>{scene}</option>)}
                </select>
                <select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)} disabled={!selectedScene} className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground disabled:opacity-60">
                  <option value="">选择 role...</option>
                  {roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}
                </select>
              </div>
            )}
            {source === 'direct' && (
              <p className="text-sm text-muted-foreground">直接进入编辑，手动填写字段与正文。</p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto px-6 py-5 lg:grid-cols-2">
            <div className="flex flex-col">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">文档编辑（content 正文）</label>
              <textarea
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                className="min-h-[60vh] w-full flex-1 rounded-md border border-border bg-card p-3 font-mono text-sm text-foreground"
                placeholder="Markdown 正文"
              />
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">名称 *</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" placeholder="skill 名称" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">描述 *</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" rows={3} placeholder="描述" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">分类</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                  {skillCategoryOptions.map((category) => <option key={category} value={category}>{formatCategory(category)}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">项目</label>
                <select value={form.projectId || ''} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                  <option value="">全局</option>
                  {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">标签</label>
                <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" placeholder="tags,逗号,分隔" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">状态</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Skill['status'] })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                  {statusOptions.map((status) => <option key={status} value={status}>{statusLabelMap[status]}</option>)}
                </select>
              </div>
              {importedFrom && (
                <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                  来源：{importedFrom.source === 'file' ? `本地文件 ${importedFrom.path}` : importedFrom.source === 'url' ? importedFrom.url : `prompt 库 ${importedFrom.scene}/${importedFrom.role}`}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-end gap-2 border-t border-border px-6 py-3">
        {step === 2 && (
          <Button variant="secondary" onClick={() => setStep(1)}>上一步</Button>
        )}
        <Button variant="secondary" onClick={onClose}>取消</Button>
        {step === 1 ? (
          <Button variant="primary" disabled={!canProceed} loading={parsing} onClick={handleNext}>下一步</Button>
        ) : (
          <Button variant="primary" loading={loading} onClick={handleSubmit}>创建 Skill</Button>
        )}
        </div>
      </div>
    </div>
  );
};

export default Skills;
