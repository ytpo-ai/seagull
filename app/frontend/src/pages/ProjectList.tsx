import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import projectService from '../services/projectService';
import type { Project } from '../types';
import {
  FolderIcon,
  PlusIcon,
  TrashIcon,
  PencilIcon,
  ArrowTopRightOnSquareIcon,
  MapPinIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline';
import { authService } from '../services/authService';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Badge } from '../components/ui/Badge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';

type StatusFilter = 'all' | 'active' | 'inactive';
type SortOrder = 'desc' | 'asc';

const ProjectList: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, showToast, clearToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);

  const { data: projects, isLoading, error, refetch } = useQuery(
    'projects',
    () => projectService.getProjects(),
  );

  const deleteMutation = useMutation(projectService.deleteProject, {
    onSuccess: () => {
      queryClient.invalidateQueries('projects');
      setPendingDelete(null);
      showToast('success', '项目已删除');
    },
    onError: (err: any) => {
      showToast('error', err?.response?.data?.message || '删除失败，请稍后重试');
    },
  });

  const handleDelete = () => {
    if (pendingDelete) {
      deleteMutation.mutate(pendingDelete.id);
    }
  };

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
          <h1 className="text-xl font-semibold text-foreground">项目管理</h1>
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
          {filteredProjects.map((project: Project) => (
            <div
              key={project.id}
              onClick={() => navigate(`/projects/${project.id}`)}
              className="bg-card rounded-xl border border-border p-5 hover:shadow-md hover:border-primary/40 transition-all cursor-pointer"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
                    <FolderIcon className="w-5 h-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-foreground truncate">{project.name}</h3>
                    {project.description && (
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">{project.description}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center space-x-1 shrink-0">
                  {project.externalLink && (
                    <button
                      onClick={(e) => handleExternalLinkClick(e, project.externalLink!)}
                      className="p-1.5 text-muted-foreground hover:text-primary rounded-lg hover:bg-muted"
                      title={`打开外部链接: ${project.externalLink}`}
                      aria-label="打开外部链接"
                    >
                      <ArrowTopRightOnSquareIcon className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/projects/${project.id}/edit`);
                    }}
                    className="p-1.5 text-muted-foreground hover:text-primary rounded-lg hover:bg-muted"
                    title="编辑"
                    aria-label="编辑项目"
                  >
                    <PencilIcon className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDelete(project);
                    }}
                    className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-destructive/10"
                    title="删除"
                    aria-label="删除项目"
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4 flex items-center space-x-4 text-xs text-muted-foreground">
                {project.localDirectory && (
                  <div className="flex items-center space-x-1 min-w-0">
                    <MapPinIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[120px]">{project.localDirectory}</span>
                  </div>
                )}
                <div className="flex items-center space-x-1 shrink-0">
                  <UserGroupIcon className="w-3.5 h-3.5" />
                  <span>{project.adminIds?.length || 0} 位管理员</span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between">
                {project.isActive ? (
                  <Badge variant="success">活跃</Badge>
                ) : (
                  <Badge variant="neutral">已禁用</Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  {project.createdAt ? new Date(project.createdAt).toLocaleDateString('zh-CN') : ''}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleDelete}
        title="删除项目"
        description={
          <>
            确定要删除项目 <span className="font-medium text-foreground">「{pendingDelete?.name}」</span> 吗？
            此操作不可撤销。
          </>
        }
        confirmText="删除"
        variant="danger"
        loading={deleteMutation.isLoading}
      />

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};

export default ProjectList;
