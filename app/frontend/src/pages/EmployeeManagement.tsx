import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import {
  employeeService,
  Employee,
  EmployeeType,
  EmployeeStatus,
  EmployeeTier,
  CreateEmployeeDto,
  UpdateEmployeeDto,
} from '../services/employeeService';
import {
  invitationService,
  Invitation,
  InvitationStatus,
  CreateInvitationDto,
  buildInvitationLink,
} from '../services/invitationService';
import { departmentService, Department } from '../services/departmentService';
import { positionService, Position } from '../services/positionService';
import { authService } from '../services/authService';
import { Button, Input, Select, Badge, Sheet, Modal, ConfirmDialog } from '../components/ui';
import { useToast } from '../hooks/useToast';
import Toast from '../components/Toast';
import {
  UserGroupIcon,
  UserPlusIcon,
  ClipboardIcon,
  ArrowPathIcon,
  TrashIcon,
  PencilSquareIcon,
  BuildingOfficeIcon,
  BriefcaseIcon,
  EnvelopeIcon,
  KeyIcon,
} from '@heroicons/react/24/outline';

const TIER_OPTIONS: Array<{ value: EmployeeTier; label: string }> = [
  { value: 'employee', label: '普通成员' },
  { value: 'admin', label: '管理员' },
];

const TIER_LABEL: Record<EmployeeTier, string> = {
  admin: '管理员',
  employee: '普通成员',
};

const STATUS_LABEL: Record<EmployeeStatus, string> = {
  [EmployeeStatus.ACTIVE]: '活跃',
  [EmployeeStatus.PROBATION]: '试用期',
  [EmployeeStatus.TERMINATED]: '已离职',
  [EmployeeStatus.ON_LEAVE]: '休假',
  [EmployeeStatus.SUSPENDED]: '已暂停',
};

const normalizeTier = (tier?: string): EmployeeTier => (tier === 'admin' ? 'admin' : 'employee');

type TabKey = 'employees' | 'departments' | 'positions' | 'invitations';

const TeamManagement: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast, showToast, clearToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>('employees');
  const [currentUser, setCurrentUser] = useState<any>(null);

  React.useEffect(() => {
    void authService.getCurrentUser().then((user) => setCurrentUser(user));
  }, []);

  const isAdmin = currentUser?.tier === 'admin';

  const employeesQuery = useQuery(['employees'], () => employeeService.getEmployeesByOrganization());
  const departmentsQuery = useQuery(['departments'], () => departmentService.list());
  const positionsQuery = useQuery(['positions'], () => positionService.list());
  const invitationsQuery = useQuery(['invitations'], () => invitationService.getByOrganization(), { enabled: isAdmin });
  const invitationStatsQuery = useQuery(['invitation-stats'], () => invitationService.getStats(), { enabled: isAdmin });

  const employees = employeesQuery.data || [];
  const departments = departmentsQuery.data || [];
  const positions = positionsQuery.data || [];
  const invitations = invitationsQuery.data || [];

  const createEmployeeMutation = useMutation(
    (data: CreateEmployeeDto) => employeeService.createEmployee(data),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['employees']);
        queryClient.invalidateQueries(['invitations']);
        queryClient.invalidateQueries(['invitation-stats']);
        showToast('success', '员工已创建，邀请记录已生成');
      },
      onError: (error: any) => showToast('error', error?.response?.data?.message || '创建员工失败，请稍后重试'),
    },
  );

  const updateEmployeeMutation = useMutation(
    ({ id, data }: { id: string; data: UpdateEmployeeDto }) => employeeService.updateEmployee(id, data),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['employees']);
        showToast('success', '员工信息已更新');
      },
      onError: (error: any) => showToast('error', error?.response?.data?.message || '更新员工失败，请稍后重试'),
    },
  );

  const deleteEmployeeMutation = useMutation(
    (id: string) => employeeService.deleteEmployee(id),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['employees']);
        queryClient.invalidateQueries(['invitations']);
        queryClient.invalidateQueries(['invitation-stats']);
        showToast('success', '员工已删除');
      },
      onError: (error: any) => showToast('error', error?.response?.data?.message || '删除员工失败，请稍后重试'),
    },
  );

  const createInvitationMutation = useMutation(
    (data: CreateInvitationDto) => invitationService.createInvitation(data),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['invitations']);
        queryClient.invalidateQueries(['invitation-stats']);
        showToast('success', '邀请已创建');
      },
      onError: (error: any) => showToast('error', error?.response?.data?.message || '创建邀请失败，请稍后重试'),
    },
  );

  const cancelInvitationMutation = useMutation(
    (id: string) => invitationService.cancelInvitation(id),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['invitations']);
        queryClient.invalidateQueries(['invitation-stats']);
        showToast('success', '邀请已取消');
      },
      onError: (error: any) => showToast('error', error?.response?.data?.message || '取消失败，请稍后重试'),
    },
  );

  const resendInvitationMutation = useMutation(
    (id: string) => invitationService.resendInvitation(id),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['invitations']);
        showToast('success', '邀请已重新发送');
      },
      onError: (error: any) => showToast('error', error?.response?.data?.message || '重发失败，请稍后重试'),
    },
  );

  const departmentMutations = useDepartmentMutations(showToast);
  const positionMutations = usePositionMutations(showToast);

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<any>; badge?: number }> = [
    { key: 'employees', label: '员工列表', icon: UserGroupIcon },
    { key: 'departments', label: '部门编辑', icon: BuildingOfficeIcon },
    { key: 'positions', label: '岗位编辑', icon: BriefcaseIcon },
  ];
  if (isAdmin) {
    tabs.push({
      key: 'invitations',
      label: '邀请加入',
      icon: EnvelopeIcon,
      badge: invitationStatsQuery.data?.pending,
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">团队管理</h1>
        <p className="text-sm text-muted-foreground">维护部门、岗位与成员档案，通过邀请链接完成新成员开通。</p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-px">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap px-4 py-2 text-sm font-medium border-b-2 ${
              activeTab === tab.key
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
            {typeof tab.badge === 'number' && tab.badge > 0 && (
              <span className="ml-1 rounded-full bg-destructive px-1.5 py-0.5 text-xs text-destructive-foreground">
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'employees' && (
        <EmployeeTab
          employees={employees}
          departments={departments}
          positions={positions}
          invitations={invitations}
          isLoading={employeesQuery.isLoading}
          isError={employeesQuery.isError}
          onRetry={() => employeesQuery.refetch()}
          onCreate={(data) => createEmployeeMutation.mutate(data)}
          onUpdate={(id, data) => updateEmployeeMutation.mutate({ id, data })}
          onDelete={(id) => deleteEmployeeMutation.mutate(id)}
          isCreating={createEmployeeMutation.isLoading}
          isUpdating={updateEmployeeMutation.isLoading}
          isDeleting={deleteEmployeeMutation.isLoading}
          canEdit={isAdmin}
          showToast={showToast}
        />
      )}

      {activeTab === 'departments' && (
        <DepartmentTab
          departments={departments}
          isLoading={departmentsQuery.isLoading}
          isError={departmentsQuery.isError}
          onRetry={() => departmentsQuery.refetch()}
          canEdit={isAdmin}
          mutations={departmentMutations}
        />
      )}

      {activeTab === 'positions' && (
        <PositionTab
          positions={positions}
          isLoading={positionsQuery.isLoading}
          isError={positionsQuery.isError}
          onRetry={() => positionsQuery.refetch()}
          canEdit={isAdmin}
          mutations={positionMutations}
        />
      )}

      {activeTab === 'invitations' && (
        <InvitationTab
          invitations={invitations}
          departments={departments}
          positions={positions}
          stats={invitationStatsQuery.data}
          currentUser={currentUser}
          isLoading={invitationsQuery.isLoading}
          isError={invitationsQuery.isError}
          onRetry={() => invitationsQuery.refetch()}
          onCreate={(data) => createInvitationMutation.mutate(data)}
          onCancel={(id) => cancelInvitationMutation.mutate(id)}
          onResend={(id) => resendInvitationMutation.mutate(id)}
          isCreating={createInvitationMutation.isLoading}
          canEdit={isAdmin}
          showToast={showToast}
        />
      )}

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};

// ===== 员工 tab =====

const EmployeeTab: React.FC<{
  employees: Employee[];
  departments: Department[];
  positions: Position[];
  invitations: Invitation[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onCreate: (data: CreateEmployeeDto) => void;
  onUpdate: (id: string, data: UpdateEmployeeDto) => void;
  onDelete: (id: string) => void;
  isCreating: boolean;
  isUpdating: boolean;
  isDeleting: boolean;
  canEdit: boolean;
  showToast: (type: 'success' | 'error', message: string) => void;
}> = ({
  employees,
  departments,
  positions,
  invitations,
  isLoading,
  isError,
  onRetry,
  onCreate,
  onUpdate,
  onDelete,
  isCreating,
  isUpdating,
  isDeleting,
  canEdit,
  showToast,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState<Employee | null>(null);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [positionFilter, setPositionFilter] = useState('');
  const [resetDialog, setResetDialog] = useState<{ employee: Employee; link: string | null } | null>(null);
  const [resetting, setResetting] = useState(false);

  const handleResetPassword = async (employee: Employee) => {
    setResetDialog({ employee, link: null });
    setResetting(true);
    try {
      const { link } = await authService.requestPasswordReset(employee.id);
      setResetDialog({ employee, link });
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || '生成重置链接失败，请稍后重试');
      setResetDialog(null);
    } finally {
      setResetting(false);
    }
  };

  const departmentNameById = useMemo(() => {
    const map: Record<string, string> = {};
    departments.forEach((d) => { map[d.id] = d.name; });
    return map;
  }, [departments]);
  const positionNameById = useMemo(() => {
    const map: Record<string, string> = {};
    positions.forEach((p) => { map[p.id] = p.name; });
    return map;
  }, [positions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (q && !`${e.name || ''} ${e.email || ''}`.toLowerCase().includes(q)) return false;
      if (departmentFilter && e.departmentId !== departmentFilter) return false;
      if (positionFilter && e.positionId !== positionFilter) return false;
      return true;
    });
  }, [employees, search, departmentFilter, positionFilter]);

  if (isLoading) {
    return <div className="text-sm text-muted-foreground py-10 text-center">加载中…</div>;
  }
  if (isError) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        加载失败
        <Button variant="ghost" size="sm" className="ml-2" onClick={onRetry}>重试</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 工具条：检索 + 筛选 + 主操作 */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索用户名 / 邮箱"
          className="max-w-xs"
        />
        <Select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} className="w-40">
          <option value="">全部部门</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </Select>
        <Select value={positionFilter} onChange={(e) => setPositionFilter(e.target.value)} className="w-40">
          <option value="">全部岗位</option>
          {positions.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
        {canEdit && (
          <div className="ml-auto">
            <Button variant="primary" onClick={() => setShowCreate(true)}>
              <UserPlusIcon className="h-4 w-4" />
              添加员工
            </Button>
          </div>
        )}
      </div>

      {employees.length === 0 ? (
        <div className="rounded-lg border border-border py-16 text-center text-sm text-muted-foreground">
          暂无员工，点击右上角「添加员工」创建第一位成员。
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-border py-16 text-center text-sm text-muted-foreground">
          无匹配员工，请调整检索或筛选条件。
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted text-left text-muted-foreground">
                <th className="px-4 py-3 font-medium">用户名</th>
                <th className="px-4 py-3 font-medium">邮箱</th>
                <th className="px-4 py-3 font-medium">身份</th>
                <th className="px-4 py-3 font-medium">部门</th>
                <th className="px-4 py-3 font-medium">岗位</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((employee) => {
                const isAccepted = employee.passwordSet !== false;
                const pendingLink = findPendingInvitationLink(employee, invitations);
                const departmentName = employee.departmentId ? departmentNameById[employee.departmentId] : undefined;
                const positionName = employee.positionId ? positionNameById[employee.positionId] : undefined;
                return (
                  <tr key={employee.id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium text-foreground">{employee.name || '-'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{employee.email || '-'}</td>
                    <td className="px-4 py-3">
                      <Badge variant={normalizeTier(employee.tier) === 'admin' ? 'info' : 'neutral'}>
                        {TIER_LABEL[normalizeTier(employee.tier)]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{departmentName || '-'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{positionName || '-'}</td>
                    <td className="px-4 py-3">
                      {!isAccepted ? (
                        <Badge variant="warning">未接受邀请</Badge>
                      ) : (
                        <Badge variant={employee.status === EmployeeStatus.ACTIVE ? 'success' : employee.status === EmployeeStatus.TERMINATED ? 'error' : 'warning'}>
                          {STATUS_LABEL[employee.status] || employee.status}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {canEdit && !isAccepted && pendingLink && (
                          <IconButton title="复制邀请链接" onClick={() => { void navigator.clipboard.writeText(pendingLink); showToast('success', '邀请链接已复制'); }}>
                            <ClipboardIcon className="h-4 w-4" />
                          </IconButton>
                        )}
                        {canEdit && isAccepted && (
                          <IconButton title="重置密码" onClick={() => handleResetPassword(employee)}>
                            <KeyIcon className="h-4 w-4" />
                          </IconButton>
                        )}
                        {canEdit && (
                          <IconButton title="编辑" onClick={() => setEditing(employee)}>
                            <PencilSquareIcon className="h-4 w-4" />
                          </IconButton>
                        )}
                        {canEdit && !isAccepted && (
                          <IconButton title="删除" onClick={() => setDeleting(employee)}>
                            <TrashIcon className="h-4 w-4" />
                          </IconButton>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <EmployeeFormModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="添加员工"
        departments={departments}
        positions={positions}
        loading={isCreating}
        onSubmit={(data) => {
          onCreate({ type: EmployeeType.HUMAN, ...data });
          setShowCreate(false);
        }}
      />

      {editing && (
        <EmployeeFormModal
          open
          onClose={() => setEditing(null)}
          title="编辑员工"
          departments={departments}
          positions={positions}
          loading={isUpdating}
          employee={editing}
          onSubmit={(data) => {
            onUpdate(editing.id, data);
            setEditing(null);
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => { if (deleting) onDelete(deleting.id); setDeleting(null); }}
        title="删除员工"
        description={`确认删除员工「${deleting?.name || deleting?.email || '-'}」？删除后不可恢复。`}
        variant="danger"
        loading={isDeleting}
      />

      {resetDialog && (
        <Sheet open onClose={() => setResetDialog(null)} title="重置密码链接" width="max-w-md">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              已为「{resetDialog.employee.name || resetDialog.employee.email || '-'}」生成密码重置链接，请复制后发送给该成员。
            </p>
            {resetDialog.link ? (
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate rounded bg-muted px-2 py-1 text-xs text-foreground">{resetDialog.link}</code>
                <IconButton
                  title="复制重置链接"
                  onClick={() => { void navigator.clipboard.writeText(resetDialog.link!); showToast('success', '重置链接已复制'); }}
                >
                  <ClipboardIcon className="h-4 w-4" />
                </IconButton>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">{resetting ? '生成中…' : '生成中…'}</div>
            )}
            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setResetDialog(null)}>关闭</Button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
};

function findPendingInvitationLink(employee: Employee, invitations: Invitation[]): string | null {
  const pending = invitations.find(
    (i) =>
      i.status === InvitationStatus.PENDING &&
      (i.employeeId === employee.id || (employee.email && i.email === employee.email)),
  );
  return pending ? buildInvitationLink(pending.code, pending.linkToken) : null;
}

const EmployeeFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  departments: Department[];
  positions: Position[];
  loading: boolean;
  employee?: Employee;
  onSubmit: (data: {
    name: string;
    email: string;
    tier: EmployeeTier;
    departmentId?: string;
    positionId?: string;
    status?: EmployeeStatus;
    syncAssistant?: boolean;
  }) => void;
}> = ({ open, onClose, title, departments, positions, loading, employee, onSubmit }) => {
  const [form, setForm] = useState({
    name: employee?.name || '',
    email: employee?.email || '',
    tier: normalizeTier(employee?.tier),
    departmentId: employee?.departmentId || '',
    positionId: employee?.positionId || '',
    status: employee?.status || EmployeeStatus.ACTIVE,
  });
  const [syncAssistant, setSyncAssistant] = useState(true);

  React.useEffect(() => {
    setForm({
      name: employee?.name || '',
      email: employee?.email || '',
      tier: normalizeTier(employee?.tier),
      departmentId: employee?.departmentId || '',
      positionId: employee?.positionId || '',
      status: employee?.status || EmployeeStatus.ACTIVE,
    });
    setSyncAssistant(true);
  }, [employee, open]);

  const { data: templateResolve } = useQuery(
    ['assistant-template-resolve', form.positionId],
    () => employeeService.resolveAssistantTemplate(form.positionId || undefined),
    { enabled: syncAssistant },
  );
  const templateSourceLabel =
    templateResolve?.source === 'position' ? '岗位模版' : templateResolve?.source === 'global' ? '全局模版' : '默认配置';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      name: form.name.trim(),
      email: form.email.trim(),
      tier: form.tier,
      departmentId: form.departmentId || undefined,
      positionId: form.positionId || undefined,
      ...(employee ? { status: form.status } : { syncAssistant }),
    });
  };

  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="用户名" required>
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="成员姓名 / 用户名"
            required
          />
        </Field>
        <Field label="邮箱" required>
          <Input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="name@company.com"
            required
          />
        </Field>
        <Field label="身份">
          <Select className="w-full" value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value as EmployeeTier })}>
            {TIER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="部门">
          <Select className="w-full" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
            <option value="">未设置</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="岗位">
          <Select className="w-full" value={form.positionId} onChange={(e) => setForm({ ...form, positionId: e.target.value })}>
            <option value="">未设置</option>
            {positions.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        </Field>
        {employee && (
          <Field label="状态">
            <Select className="w-full" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeStatus })}>
              {Object.values(EmployeeStatus).map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </Select>
          </Field>
        )}
        {!employee && (
          <div className="rounded-md border border-border p-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={syncAssistant}
                onChange={(e) => setSyncAssistant(e.target.checked)}
                className="h-4 w-4"
              />
              <span className="text-sm text-foreground">同步创建助理</span>
            </label>
            {syncAssistant && (
              <p className="mt-2 text-xs text-muted-foreground">
                将使用的模版助理：
                {templateResolve
                  ? `${templateResolve.templateAgentName || '默认配置'}（${templateSourceLabel}）`
                  : '解析中…'}
              </p>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>取消</Button>
          <Button type="submit" variant="primary" loading={loading}>{employee ? '保存修改' : '添加'}</Button>
        </div>
      </form>
    </Modal>
  );
};

// ===== 部门 tab =====

function useDepartmentMutations(showToast: (type: 'success' | 'error', message: string) => void) {
  const queryClient = useQueryClient();
  const create = useMutation((data: { name: string; description?: string }) => departmentService.create(data), {
    onSuccess: () => { queryClient.invalidateQueries(['departments']); showToast('success', '部门已创建'); },
    onError: (e: any) => showToast('error', e?.response?.data?.message || '创建部门失败'),
  });
  const update = useMutation(({ id, data }: { id: string; data: { name: string; description?: string } }) => departmentService.update(id, data), {
    onSuccess: () => { queryClient.invalidateQueries(['departments']); showToast('success', '部门已更新'); },
    onError: (e: any) => showToast('error', e?.response?.data?.message || '更新部门失败'),
  });
  const remove = useMutation((id: string) => departmentService.remove(id), {
    onSuccess: () => { queryClient.invalidateQueries(['departments']); showToast('success', '部门已删除'); },
    onError: (e: any) => showToast('error', e?.response?.data?.message || '删除部门失败'),
  });
  return { create, update, remove };
}

const DepartmentTab: React.FC<{
  departments: Department[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  canEdit: boolean;
  mutations: ReturnType<typeof useDepartmentMutations>;
}> = ({ departments, isLoading, isError, onRetry, canEdit, mutations }) => {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState<Department | null>(null);

  if (isLoading) return <div className="py-10 text-center text-sm text-muted-foreground">加载中…</div>;
  if (isError) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        加载失败 <Button variant="ghost" size="sm" onClick={onRetry}>重试</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => { setEditing(null); setShowForm(true); }}>
            <BuildingOfficeIcon className="h-4 w-4" />
            添加部门
          </Button>
        </div>
      )}

      {departments.length === 0 ? (
        <div className="rounded-lg border border-border py-16 text-center text-sm text-muted-foreground">
          暂无部门，点击右上角「添加部门」创建。
        </div>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-2 font-medium">部门名称</th>
              <th className="py-2 font-medium">描述</th>
              <th className="py-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {departments.map((d) => (
              <tr key={d.id} className="border-b last:border-0">
                <td className="py-3 text-foreground">{d.name}</td>
                <td className="py-3 text-muted-foreground">{d.description || '-'}</td>
                <td className="py-3">
                  {canEdit && (
                    <div className="flex justify-end gap-1">
                      <IconButton title="编辑" onClick={() => { setEditing(d); setShowForm(true); }}>
                        <PencilSquareIcon className="h-4 w-4" />
                      </IconButton>
                      <IconButton title="删除" onClick={() => setDeleting(d)}>
                        <TrashIcon className="h-4 w-4" />
                      </IconButton>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <DepartmentFormSheet
        open={showForm}
        onClose={() => setShowForm(false)}
        department={editing || undefined}
        loading={editing ? mutations.update.isLoading : mutations.create.isLoading}
        onSubmit={(data) => {
          if (editing) mutations.update.mutate({ id: editing.id, data });
          else mutations.create.mutate(data);
          setShowForm(false);
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => { if (deleting) mutations.remove.mutate(deleting.id); setDeleting(null); }}
        title="删除部门"
        description={`确认删除部门「${deleting?.name}」？删除后不可恢复。`}
        variant="danger"
        loading={mutations.remove.isLoading}
      />
    </div>
  );
};

const DepartmentFormSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  department?: Department;
  loading: boolean;
  onSubmit: (data: { name: string; description?: string }) => void;
}> = ({ open, onClose, department, loading, onSubmit }) => {
  const [name, setName] = useState(department?.name || '');
  const [description, setDescription] = useState(department?.description || '');

  React.useEffect(() => {
    setName(department?.name || '');
    setDescription(department?.description || '');
  }, [department, open]);

  return (
    <Sheet open={open} onClose={onClose} title={department ? '编辑部门' : '添加部门'} width="max-w-md">
      <form
        onSubmit={(e) => { e.preventDefault(); onSubmit({ name: name.trim(), description: description.trim() || undefined }); }}
        className="space-y-4"
      >
        <Field label="部门名称" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：研发部" required />
        </Field>
        <Field label="描述">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="部门职责说明（可选）" />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>取消</Button>
          <Button type="submit" variant="primary" loading={loading}>{department ? '保存' : '添加'}</Button>
        </div>
      </form>
    </Sheet>
  );
};

// ===== 岗位 tab =====

function usePositionMutations(showToast: (type: 'success' | 'error', message: string) => void) {
  const queryClient = useQueryClient();
  const create = useMutation((data: { name: string; code?: string; description?: string }) => positionService.create(data), {
    onSuccess: () => { queryClient.invalidateQueries(['positions']); showToast('success', '岗位已创建'); },
    onError: (e: any) => showToast('error', e?.response?.data?.message || '创建岗位失败'),
  });
  const update = useMutation(({ id, data }: { id: string; data: { name: string; code?: string; description?: string } }) => positionService.update(id, data), {
    onSuccess: () => { queryClient.invalidateQueries(['positions']); showToast('success', '岗位已更新'); },
    onError: (e: any) => showToast('error', e?.response?.data?.message || '更新岗位失败'),
  });
  const remove = useMutation((id: string) => positionService.remove(id), {
    onSuccess: () => { queryClient.invalidateQueries(['positions']); showToast('success', '岗位已删除'); },
    onError: (e: any) => showToast('error', e?.response?.data?.message || '删除岗位失败'),
  });
  return { create, update, remove };
}

const PositionTab: React.FC<{
  positions: Position[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  canEdit: boolean;
  mutations: ReturnType<typeof usePositionMutations>;
}> = ({ positions, isLoading, isError, onRetry, canEdit, mutations }) => {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Position | null>(null);
  const [deleting, setDeleting] = useState<Position | null>(null);

  if (isLoading) return <div className="py-10 text-center text-sm text-muted-foreground">加载中…</div>;
  if (isError) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        加载失败 <Button variant="ghost" size="sm" onClick={onRetry}>重试</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => { setEditing(null); setShowForm(true); }}>
            <BriefcaseIcon className="h-4 w-4" />
            添加岗位
          </Button>
        </div>
      )}

      {positions.length === 0 ? (
        <div className="rounded-lg border border-border py-16 text-center text-sm text-muted-foreground">
          暂无岗位，点击右上角「添加岗位」创建。
        </div>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-2 font-medium">岗位名称</th>
              <th className="py-2 font-medium">编码</th>
              <th className="py-2 font-medium">描述</th>
              <th className="py-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {positions.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className="py-3 text-foreground">{p.name}</td>
                <td className="py-3 font-mono text-xs text-muted-foreground">{p.code}</td>
                <td className="py-3 text-muted-foreground">{p.description || '-'}</td>
                <td className="py-3">
                  {canEdit && (
                    <div className="flex justify-end gap-1">
                      <IconButton title="编辑" onClick={() => { setEditing(p); setShowForm(true); }}>
                        <PencilSquareIcon className="h-4 w-4" />
                      </IconButton>
                      <IconButton title="删除" onClick={() => setDeleting(p)}>
                        <TrashIcon className="h-4 w-4" />
                      </IconButton>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <PositionFormSheet
        open={showForm}
        onClose={() => setShowForm(false)}
        position={editing || undefined}
        loading={editing ? mutations.update.isLoading : mutations.create.isLoading}
        onSubmit={(data) => {
          if (editing) mutations.update.mutate({ id: editing.id, data });
          else mutations.create.mutate(data);
          setShowForm(false);
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => { if (deleting) mutations.remove.mutate(deleting.id); setDeleting(null); }}
        title="删除岗位"
        description={`确认删除岗位「${deleting?.name}」？删除后不可恢复。`}
        variant="danger"
        loading={mutations.remove.isLoading}
      />
    </div>
  );
};

const PositionFormSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  position?: Position;
  loading: boolean;
  onSubmit: (data: { name: string; code?: string; description?: string }) => void;
}> = ({ open, onClose, position, loading, onSubmit }) => {
  const [name, setName] = useState(position?.name || '');
  const [code, setCode] = useState(position?.code || '');
  const [description, setDescription] = useState(position?.description || '');

  React.useEffect(() => {
    setName(position?.name || '');
    setCode(position?.code || '');
    setDescription(position?.description || '');
  }, [position, open]);

  return (
    <Sheet open={open} onClose={onClose} title={position ? '编辑岗位' : '添加岗位'} width="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ name: name.trim(), code: code.trim() || undefined, description: description.trim() || undefined });
        }}
        className="space-y-4"
      >
        <Field label="岗位名称" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：研发" required />
        </Field>
        <Field label="编码">
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="唯一编码，留空自动生成" />
        </Field>
        <Field label="描述">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="岗位职责说明（可选）" />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>取消</Button>
          <Button type="submit" variant="primary" loading={loading}>{position ? '保存' : '添加'}</Button>
        </div>
      </form>
    </Sheet>
  );
};

// ===== 邀请 tab =====

const InvitationTab: React.FC<{
  invitations: Invitation[];
  departments: Department[];
  positions: Position[];
  stats: any;
  currentUser: any;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onCreate: (data: CreateInvitationDto) => void;
  onCancel: (id: string) => void;
  onResend: (id: string) => void;
  isCreating: boolean;
  canEdit: boolean;
  showToast: (type: 'success' | 'error', message: string) => void;
}> = ({ invitations, departments, positions, stats, currentUser, isLoading, isError, onRetry, onCreate, onCancel, onResend, isCreating, canEdit, showToast }) => {
  const [showForm, setShowForm] = useState(false);
  const [cancelling, setCancelling] = useState<Invitation | null>(null);

  const departmentNameById = useMemo(() => {
    const map: Record<string, string> = {};
    departments.forEach((d) => { map[d.id] = d.name; });
    return map;
  }, [departments]);
  const positionNameById = useMemo(() => {
    const map: Record<string, string> = {};
    positions.forEach((p) => { map[p.id] = p.name; });
    return map;
  }, [positions]);

  if (isLoading) return <div className="py-10 text-center text-sm text-muted-foreground">加载中…</div>;
  if (isError) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        加载失败 <Button variant="ghost" size="sm" onClick={onRetry}>重试</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-4">
        <StatCard label="总邀请" value={stats?.total || 0} />
        <StatCard label="待处理" value={stats?.pending || 0} tone="warning" />
        <StatCard label="已接受" value={stats?.accepted || 0} tone="success" />
        <StatCard label="已失效" value={stats?.expired || 0} tone="error" />
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => setShowForm(true)}>
            <UserPlusIcon className="h-4 w-4" />
            创建邀请
          </Button>
        </div>
      )}

      {invitations.length === 0 ? (
        <div className="rounded-lg border border-border py-16 text-center text-sm text-muted-foreground">
          暂无邀请，点击右上角「创建邀请」。
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted text-left text-muted-foreground">
                <th className="px-4 py-3 font-medium">被邀请人</th>
                <th className="px-4 py-3 font-medium">身份</th>
                <th className="px-4 py-3 font-medium">邀请链接</th>
                <th className="px-4 py-3 font-medium">状态</th>
                <th className="px-4 py-3 font-medium">过期时间</th>
                <th className="px-4 py-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {invitations.map((inv) => {
                const link = buildInvitationLink(inv.code, inv.linkToken);
                return (
                  <tr key={inv.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      <div className="text-foreground">{inv.name || inv.email || '-'}</div>
                      {inv.email && <div className="text-xs text-muted-foreground">{inv.email}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={normalizeTier(inv.tier) === 'admin' ? 'info' : 'neutral'}>
                        {TIER_LABEL[normalizeTier(inv.tier)]}
                      </Badge>
                      {(inv.departmentId || inv.positionId) && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {[inv.departmentId ? departmentNameById[inv.departmentId] : undefined, inv.positionId ? positionNameById[inv.positionId] : undefined]
                            .filter(Boolean)
                            .join(' / ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex max-w-xs items-center gap-2">
                        <code className="truncate rounded bg-muted px-2 py-1 text-xs">{link}</code>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => { void navigator.clipboard.writeText(link); showToast('success', '邀请链接已复制'); }}
                            className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            title="复制邀请链接"
                          >
                            <ClipboardIcon className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <InvitationStatusBadge status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(inv.expiresAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      {canEdit && inv.status === InvitationStatus.PENDING && (
                        <div className="flex justify-end gap-1">
                          <IconButton title="重新发送" onClick={() => onResend(inv.id)}>
                            <ArrowPathIcon className="h-4 w-4" />
                          </IconButton>
                          <IconButton title="取消" onClick={() => setCancelling(inv)}>
                            <TrashIcon className="h-4 w-4" />
                          </IconButton>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <InvitationFormSheet
        open={showForm}
        onClose={() => setShowForm(false)}
        departments={departments}
        positions={positions}
        currentUser={currentUser}
        loading={isCreating}
        onSubmit={(data) => { onCreate(data); setShowForm(false); }}
      />

      <ConfirmDialog
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={() => { if (cancelling) onCancel(cancelling.id); setCancelling(null); }}
        title="取消邀请"
        description={`确认取消对「${cancelling?.name || cancelling?.email || '-'}」的邀请？`}
        variant="danger"
      />
    </div>
  );
};

const InvitationFormSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  departments: Department[];
  positions: Position[];
  currentUser: any;
  loading: boolean;
  onSubmit: (data: CreateInvitationDto) => void;
}> = ({ open, onClose, departments, positions, currentUser, loading, onSubmit }) => {
  const [form, setForm] = useState({
    name: '',
    email: '',
    tier: 'employee' as EmployeeTier,
    departmentId: '',
    positionId: '',
    expiresInDays: 7,
  });

  React.useEffect(() => {
    setForm({ name: '', email: '', tier: 'employee', departmentId: '', positionId: '', expiresInDays: 7 });
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title="创建邀请" width="max-w-lg">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({
            invitedBy: currentUser?.id || '',
            invitedByName: currentUser?.name || currentUser?.email || '',
            name: form.name.trim(),
            email: form.email.trim(),
            tier: form.tier,
            departmentId: form.departmentId || undefined,
            positionId: form.positionId || undefined,
            expiresInDays: form.expiresInDays,
          });
        }}
        className="space-y-4"
      >
        <Field label="用户名" required>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="被邀请人姓名 / 用户名" required />
        </Field>
        <Field label="邮箱" required>
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@company.com" required />
        </Field>
        <Field label="身份">
          <Select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value as EmployeeTier })}>
            {TIER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="部门">
            <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
              <option value="">未设置</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="岗位">
            <Select value={form.positionId} onChange={(e) => setForm({ ...form, positionId: e.target.value })}>
              <option value="">未设置</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="有效期">
          <Select value={form.expiresInDays} onChange={(e) => setForm({ ...form, expiresInDays: Number(e.target.value) })}>
            <option value={3}>3 天</option>
            <option value={7}>7 天</option>
            <option value={14}>14 天</option>
            <option value={30}>30 天</option>
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>取消</Button>
          <Button type="submit" variant="primary" loading={loading}>创建邀请</Button>
        </div>
      </form>
    </Sheet>
  );
};

// ===== 通用小组件 =====

const Field: React.FC<{ label: string; required?: boolean; children: React.ReactNode }> = ({ label, required, children }) => (
  <label className="block text-sm">
    <span className="mb-1 block font-medium text-foreground">
      {label}
      {required && <span className="ml-0.5 text-destructive">*</span>}
    </span>
    {children}
  </label>
);

const IconButton: React.FC<{ title: string; onClick: () => void; children: React.ReactNode }> = ({ title, onClick, children }) => (
  <button type="button" onClick={onClick} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" title={title}>
    {children}
  </button>
);

const StatCard: React.FC<{ label: string; value: number; tone?: 'success' | 'warning' | 'error' }> = ({ label, value, tone }) => {
  const toneClass = tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : tone === 'error' ? 'text-destructive' : 'text-foreground';
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className={`text-2xl font-semibold ${toneClass}`}>{value}</div>
      <div className="text-sm text-muted-foreground">{label}</div>
    </div>
  );
};

const InvitationStatusBadge: React.FC<{ status: InvitationStatus }> = ({ status }) => {
  const map: Record<InvitationStatus, { variant: 'warning' | 'success' | 'muted'; label: string }> = {
    [InvitationStatus.PENDING]: { variant: 'warning', label: '待处理' },
    [InvitationStatus.ACCEPTED]: { variant: 'success', label: '已接受' },
    [InvitationStatus.EXPIRED]: { variant: 'muted', label: '已过期' },
    [InvitationStatus.CANCELLED]: { variant: 'muted', label: '已取消' },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
};

export default TeamManagement;
