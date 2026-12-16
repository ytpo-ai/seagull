import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from 'react-query';
import projectService from '../services/projectService';
import type { Project } from '../types';
import {
  FolderIcon,
  PlusIcon,
  ArrowTopRightOnSquareIcon,
  MapPinIcon,
  UserGroupIcon,
  CommandLineIcon,
  UserIcon,
} from '@heroicons/react/24/outline';
import { authService } from '../services/authService';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';

type StatusFilter = 'all' | 'active' | 'inactive';
type SortOrder = 'desc' | 'asc';

const ProjectList: React.FC = () => {
  const navigate = useNavigate();
  const { toast, showToast, clearToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  const { data: projects, isLoading, error, refetch } = useQuery(
    'projects',
    () => projectService.getProjects(),
  );
  const { data: currentUser } = useQuery('current-user', () => authService.getCurrentUser());

  const handleExternalLinkClick = async (e: React.MouseEvent, externalLink: string) => {
    e.stopPropagation();
    try {
      const result = await authService.generateGenericRedirectToken();
      const baseUrl = externalLink.replace(/\/$/, '');
      const separator = baseUrl.includes('?') ? '&' : '?';
      const targetUrl = `${baseUrl}${separator}token=${encodeURIComponent(result.redirectToken)}`;
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } catch {
      showToast('error', '打开外部链接失败，请稍后重试');
    }
  };

  const filteredProjects = useMemo(() => {
    const list = (projects || []).filter((p: Project) => {
      const keyword = search.trim().toLowerCase();
      const matchesSearch =
        !keyword ||
        p.name.toLowerCase().includes(keyword) ||
        (p.description || '').toLowerCase().includes(keyword);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' ? p.isActive : !p.isActive);
      return matchesSearch && matchesStatus;
    });

    return list.sort((a: Project, b: Project) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return sortOrder === 'desc' ? tb - ta : ta - tb;
    });
  }, [projects, search, statusFilter, sortOrder]);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-center text-destructive">
          <p className="text-lg font-medium">加载失败</p>
          <p className="text-sm mt-1">{(error as any)?.message || '未知错误'}</p>
          <Button variant="secondary" size="md" className="mt-4" onClick={() => refetch()}>
            重试
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">项目</h1>
          <p className="text-sm text-muted-foreground mt-1">管理项目空间，分配 Agent 和 API Key</p>
        </div>
        <Button variant="primary" size="md" onClick={() => navigate('/projects/new')}>
          <PlusIcon className="w-5 h-5 mr-2" aria-hidden="true" />
          新建项目
        </Button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索项目名称或描述"
          className="max-w-xs"
        />
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className="w-36"
        >
          <option value="all">全部状态</option>
          <option value="active">活跃</option>
          <option value="inactive">已禁用</option>
        </Select>
        <Select
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as SortOrder)}
          className="w-36"
        >
          <option value="desc">最近创建</option>
          <option value="asc">最早创建</option>
        </Select>
      </div>

      {/* Project Cards */}
      {(!projects || projects.length === 0) ? (
        <div className="text-center py-16 bg-card rounded-xl border border-border">
          <FolderIcon className="w-16 h-16 mx-auto text-muted-foreground/40" />
          <p className="mt-4 text-muted-foreground">暂无项目，点击右上角「新建项目」创建</p>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="text-center py-16 bg-card rounded-xl border border-border">
          <FolderIcon className="w-16 h-16 mx-auto text-muted-foreground/40" />
          <p className="mt-4 text-muted-foreground">未找到匹配的项目</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map((project: Project) => {
            const roleLabel = project.adminIds?.includes(currentUser?.id ?? '')
              ? '管理员'
              : project.memberIds?.includes(currentUser?.id ?? '')
                ? '成员'
                : '非成员';
            return (
              <div
                key={project.id}
                onClick={() => navigate(`/projects/${project.id}`)}
                className="rounded-xl border border-border bg-card shadow-sm transition hover:shadow-md cursor-pointer"
              >
                {/* header：左 slug，右状态 */}
                <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-border bg-muted/40 px-5 py-2.5">
                  <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">
                    {project.slug || '—'}
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      project.isActive ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {project.isActive ? '活跃' : '已禁用'}
                  </span>
                </div>

                <div className="p-5">
                  {/* 名称 + 描述 */}
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                      <FolderIcon className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-foreground truncate">{project.name}</h3>
                      {project.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{project.description}</p>
                      )}
                    </div>
                  </div>

                  {/* 信息行：成员数 + bot 数（+ 本地目录若有） */}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      <UserGroupIcon className="h-3 w-3" />
                      {project.adminIds?.length || 0} 位管理员 + {project.memberIds?.length || 0} 位成员
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      <CommandLineIcon className="h-3 w-3" />
                      Bot {project.botCount ?? 0}
                    </span>
                    {project.localDirectory && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        <MapPinIcon className="h-3 w-3" />
                        <span className="truncate max-w-[120px]">{project.localDirectory}</span>
                      </span>
                    )}
                  </div>

                  {/* footer：左角色，右外部链接（无则不显示） */}
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2">
                    <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <UserIcon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{roleLabel}</span>
                    </span>
                    {project.externalLink && (
                      <button
                        onClick={(e) => handleExternalLinkClick(e, project.externalLink!)}
                        className="inline-flex shrink-0 items-center gap-1 text-xs text-primary hover:underline"
                        title={`打开外部链接: ${project.externalLink}`}
                        aria-label="打开外部链接"
                      >
                        <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                        外部链接
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};

export default ProjectList;
