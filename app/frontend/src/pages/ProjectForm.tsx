import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import projectService from '../services/projectService';
import { employeeService, Employee } from '../services/employeeService';
import type { UpdateProjectDto } from '../types';
import { ArrowLeftIcon } from '@heroicons/react/24/outline';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';

const SLUG_PATTERN = /^[a-z0-9-_]+$/;

const ProjectForm: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isEdit = !!id;
  const { toast, showToast, clearToast } = useToast();

  const [form, setForm] = useState<UpdateProjectDto>({
    name: '',
    slug: '',
    description: '',
    localDirectory: '',
    externalLink: '',
    adminIds: [],
    isActive: true,
  });
  const [adminSearch, setAdminSearch] = useState('');
  const [showAdminDropdown, setShowAdminDropdown] = useState(false);
  const [error, setError] = useState('');

  const { data: project, isLoading: loadingProject } = useQuery(
    ['project', id],
    () => projectService.getProject(id!),
    { enabled: isEdit },
  );

  const { data: employees = [] } = useQuery('employees-organization', () =>
    employeeService.getEmployees(),
  );

  useEffect(() => {
    if (project && isEdit) {
      setForm({
        name: project.name,
        slug: project.slug || '',
        description: project.description || '',
        localDirectory: project.localDirectory || '',
        externalLink: project.externalLink || '',
        adminIds: project.adminIds || [],
        isActive: project.isActive,
      });
    }
  }, [project, isEdit]);

  const saveMutation = useMutation(
    (data: UpdateProjectDto) =>
      isEdit ? projectService.updateProject(id!, data) : projectService.createProject(data as any),
    {
      onSuccess: (result) => {
        queryClient.invalidateQueries('projects');
        if (isEdit) {
          queryClient.invalidateQueries(['project', id]);
        }
        showToast('success', isEdit ? '项目已保存' : '项目已创建');
        navigate(isEdit ? `/projects/${(result as any).id || id}` : `/projects/${(result as any).id}`);
      },
      onError: (err: any) => {
        setError(err?.response?.data?.message || '保存失败，请稍后重试');
      },
    },
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name?.trim()) {
      setError('项目名称不能为空');
      return;
    }
    const slug = (form.slug || '').trim();
    if (slug && !SLUG_PATTERN.test(slug)) {
      setError('Slug 仅允许小写字母、数字、连字符和下划线');
      return;
    }
    // 创建项目时后端不接受 isActive（创建固定为 true），移除该字段避免 whitelist 校验报错
    const payload: UpdateProjectDto = { ...form, slug };
    if (!isEdit) {
      delete payload.isActive;
    }
    saveMutation.mutate(payload);
  };

  const employeeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employees) {
      map.set(emp.id, emp.name || emp.email || emp.id);
    }
    return map;
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const selected = new Set(form.adminIds || []);
    const kw = adminSearch.trim().toLowerCase();
    return employees.filter(
      (emp: Employee) =>
        !selected.has(emp.id) &&
        (!kw ||
          (emp.name || '').toLowerCase().includes(kw) ||
          (emp.email || '').toLowerCase().includes(kw)),
    );
  }, [employees, form.adminIds, adminSearch]);

  const addAdmin = (emp: Employee) => {
    setForm({ ...form, adminIds: [...(form.adminIds || []), emp.id] });
    setAdminSearch('');
  };

  const removeAdmin = (adminId: string) => {
    setForm({ ...form, adminIds: form.adminIds?.filter((a) => a !== adminId) || [] });
  };

  if (isEdit && loadingProject) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <button
        onClick={() => navigate(isEdit ? `/projects/${id}` : '/projects')}
        className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
      >
        <ArrowLeftIcon className="w-4 h-4 mr-1" />
        {isEdit ? '返回项目详情' : '返回项目列表'}
      </button>

      <div className="bg-card rounded-xl border border-border p-6">
        <h1 className="text-xl font-semibold text-foreground mb-6">
          {isEdit ? '编辑项目' : '新建项目'}
        </h1>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              项目名称 <span className="text-destructive">*</span>
            </label>
            <Input
              type="text"
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="输入项目名称"
            />
          </div>

          {/* Slug */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">
              Slug（项目目录名）
            </label>
            <Input
              type="text"
              value={form.slug || ''}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              placeholder="留空则按项目名称自动生成，例如 life_script"
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Rock 会用它作为工作区下的项目目录名；仅小写字母/数字/连字符/下划线。
            </p>
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">项目描述</label>
            <Textarea
              value={form.description || ''}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="简要描述项目"
              rows={3}
              className="resize-none"
            />
          </div>

          {/* Local Directory */}
          {!isEdit && (
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">本地目录</label>
              <Input
                type="text"
                value={form.localDirectory || ''}
                onChange={(e) => setForm({ ...form, localDirectory: e.target.value })}
                placeholder="例如 /Users/van/Projects/my-app"
                className="font-mono"
              />
            </div>
          )}

          {/* External Link */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">外部链接</label>
            <Input
              type="text"
              value={form.externalLink || ''}
              onChange={(e) => setForm({ ...form, externalLink: e.target.value })}
              placeholder="例如 https://example.com/project"
            />
          </div>

          {/* Admin */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1">管理员</label>
            <p className="text-xs text-muted-foreground mb-2">搜索并选择员工作为项目管理员</p>
            <div className="relative">
              <Input
                type="text"
                value={adminSearch}
                onChange={(e) => {
                  setAdminSearch(e.target.value);
                  setShowAdminDropdown(true);
                }}
                onFocus={() => setShowAdminDropdown(true)}
                onBlur={() => setTimeout(() => setShowAdminDropdown(false), 150)}
                placeholder="搜索员工姓名或邮箱"
              />
              {showAdminDropdown && (
                <div className="absolute z-10 mt-1 w-full bg-card border border-border rounded-lg shadow-lg max-h-56 overflow-y-auto">
                  {filteredEmployees.length === 0 ? (
                    <p className="px-3 py-2 text-sm text-muted-foreground">未找到可添加的员工</p>
                  ) : (
                    filteredEmployees.map((emp: Employee) => (
                      <button
                        key={emp.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          addAdmin(emp);
                        }}
                        className="w-full flex items-center px-3 py-2 text-left text-sm text-foreground hover:bg-muted"
                      >
                        <span className="truncate">{emp.name || emp.email || emp.id}</span>
                        {emp.email && (
                          <span className="ml-2 text-xs text-muted-foreground truncate">{emp.email}</span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            {form.adminIds && form.adminIds.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {form.adminIds.map((adminId) => (
                  <span
                    key={adminId}
                    className="inline-flex items-center px-2 py-1 rounded-md bg-muted text-sm text-foreground"
                  >
                    {employeeNameMap.get(adminId) || adminId}
                    <button
                      type="button"
                      onClick={() => removeAdmin(adminId)}
                      className="ml-1.5 text-muted-foreground hover:text-destructive"
                      aria-label={`移除管理员 ${employeeNameMap.get(adminId) || adminId}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Active */}
          {isEdit && (
            <div className="flex items-center space-x-3">
              <label className="text-sm font-medium text-foreground">启用状态</label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive ?? true}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-muted peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary/50 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-background after:border-border after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
              </label>
              <span className="text-sm text-muted-foreground">{form.isActive ? '启用' : '禁用'}</span>
            </div>
          )}

          {error && (
            <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => navigate(isEdit ? `/projects/${id}` : '/projects')}
            >
              取消
            </Button>
            <Button type="submit" variant="primary" loading={saveMutation.isLoading}>
              保存
            </Button>
          </div>
        </form>
      </div>

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};

export default ProjectForm;
