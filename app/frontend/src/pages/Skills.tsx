import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  CheckIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
  WrenchScrewdriverIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { skillService, SkillDocChange, SkillPagedResponse } from '../services/skillService';
import { agentService } from '../services/agentService';
import { promptRegistryService } from '../services/promptRegistryService';
import projectService from '../services/projectService';
import { Project, Skill } from '../types';
import { Button } from '../components/ui/Button';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { MarkdownEditor } from '../components/ui/MarkdownEditor';
import Toast from '../components/Toast';
import { useToast } from '../hooks/useToast';

const statusOptions: Array<Skill['status']> = ['active', 'experimental', 'deprecated', 'disabled', 'candidate'];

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

const ACTIVATION_RULES = ['must', 'no', 'enable'] as const;

const activationTagTip =
  '激活标签格式「level:label:rule」：level 为匹配层级（1/2/3…，从小到大逐层求值），label 为匹配关键词，rule 为匹配规则。\n' +
  '· no：命中即禁用（不注入）。\n· must：必须命中才启用，未命中即禁用。\n· enable：命中作为启用提示（不阻断）。';

const sortOptions = [
  { value: 'updatedAt:desc', label: '更新时间（新→旧）' },
  { value: 'updatedAt:asc', label: '更新时间（旧→新）' },
  { value: 'name:asc', label: '名称 A→Z' },
  { value: 'name:desc', label: '名称 Z→A' },
] as const;

type SortField = 'updatedAt' | 'name';
type SortOrder = 'asc' | 'desc';

interface SkillFormPayload {
  name: string;
  description: string;
  tags: string[];
  activationTags: string[];
  projectId?: string;
  status: Skill['status'];
  content: string;
  metadata?: Record<string, any>;
  builtinForAllBots: boolean;
  deployToExecutor: boolean;
}

const CHANGED_FIELD_LABELS: Record<string, string> = {
  content: '正文',
  description: '描述',
  name: '名称',
  tags: '标签',
  status: '状态',
  projectId: '项目',
  metadata: '元数据',
  builtinForAllBots: '全员内置',
  deployToExecutor: '部署执行器',
  category: '类别',
  contentType: '内容类型',
  contentHash: '内容哈希',
  contentSize: '内容大小',
};

const DEVELOPER_FLAG_COPY = {
  builtinForAllBots: {
    label: '全员 bot 默认内置',
    tip: '勾选后，所有 bot（含专属助理）在创建与 seed 导入时自动绑定并默认激活该 skill；勾选当刻会回填给现存 bot。取消勾选不会自动解绑已绑定的 bot，需要时请到「Agent 绑定」Tab 手动解绑。',
  },
  deployToExecutor: {
    label: '部署到执行 Agent',
    tip: '勾选后，当 Rock 部署绑定了该 skill 的 bot 时，会把该 skill 安装到执行器的 skill 目录（dsh ~/.dsh/skills、codex ~/.codex/skills、opencode ~/.config/opencode/skills），供执行 agent 使用。适合工作指导类 skill（如 seagull-bot-rd-worker）。',
  },
} as const;

const DeveloperFlagsEditor: React.FC<{
  values: { builtinForAllBots: boolean; deployToExecutor: boolean };
  activationTags: string[];
  onChange: (patch: Partial<Pick<SkillFormPayload, 'builtinForAllBots' | 'deployToExecutor'>>) => void;
  onActivationTagsChange: (tags: string[]) => void;
}> = ({ values, activationTags, onChange, onActivationTagsChange }) => (
  <div className="space-y-3 rounded-md border border-border bg-muted/40 p-3">
    <p className="text-xs font-medium text-muted-foreground">开发者属性</p>
    {(['builtinForAllBots', 'deployToExecutor'] as const).map((key) => (
      <label key={key} className="block">
        <span className="inline-flex items-center text-sm text-foreground">
          <input
            type="checkbox"
            checked={values[key]}
            onChange={(e) => onChange({ [key]: e.target.checked })}
            className="h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500"
          />
          <span className="ml-2">{DEVELOPER_FLAG_COPY[key].label}</span>
        </span>
        <span className="mt-1 block pl-6 text-xs text-muted-foreground">{DEVELOPER_FLAG_COPY[key].tip}</span>
      </label>
    ))}
    <div className="border-t border-border pt-3">
      <span className="text-sm text-foreground">激活标签</span>
      <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{activationTagTip}</p>
      <div className="mt-2">
        <ActivationTagsEditor value={activationTags} onChange={onActivationTagsChange} />
      </div>
    </div>
  </div>
);

interface ActivationTagDraft {
  level: string;
  label: string;
  rule: string;
}

function parseActivationTags(tags: string[]): ActivationTagDraft[] {
  const result: ActivationTagDraft[] = [];
  for (const tag of tags || []) {
    const parts = String(tag || '').split(':');
    if (
      parts.length === 3 &&
      /^[1-9]\d*$/.test(parts[0]) &&
      parts[1].trim().length > 0 &&
      (ACTIVATION_RULES as readonly string[]).includes(parts[2])
    ) {
      result.push({ level: parts[0], label: parts[1].trim(), rule: parts[2] });
    }
  }
  return result;
}

function serializeActivationTags(activation: ActivationTagDraft[]): string[] {
  return activation
    .filter((t) => /^[1-9]\d*$/.test(t.level) && t.label.trim().length > 0 && t.rule)
    .map((t) => `${t.level}:${t.label.trim()}:${t.rule}`);
}

/** 把完整 md 拆成 frontmatter 与正文（供双模式视图同步正文）。 */
function splitMd(raw: string): { frontmatter: string; body: string } {
  const normalized = String(raw || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines[0]?.trim() !== '---') return { frontmatter: '', body: normalized.trim() };
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '---') {
      return {
        frontmatter: lines.slice(0, i + 1).join('\n'),
        body: lines.slice(i + 1).join('\n').trim(),
      };
    }
  }
  return { frontmatter: '', body: normalized.trim() };
}

function yamlScalar(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  const s = String(value);
  if (s === '' || /[:#\n"']/.test(s) || s !== s.trim()) return JSON.stringify(s);
  return s;
}

/** 最小 YAML 序列化（对象/标量数组/嵌套对象），输出与后端 parseYamlLike 兼容。 */
function yamlSerialize(value: unknown, indent: number): string {
  const pad = '  '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return `${pad}[]`;
    return value
      .map((item) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const nested = yamlSerialize(item, indent + 1);
          const lines = nested.split('\n');
          return `${pad}- ${lines[0].trim()}\n${lines.slice(1).join('\n')}`;
        }
        return `${pad}- ${yamlScalar(item)}`;
      })
      .join('\n');
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return `${pad}{}`;
    return entries
      .map(([k, v]) => {
        if (v && typeof v === 'object') {
          return `${pad}${k}:\n${yamlSerialize(v, indent + 1)}`;
        }
        return `${pad}${k}: ${yamlScalar(v)}`;
      })
      .join('\n');
  }
  return `${pad}${yamlScalar(value)}`;
}

const METADATA_BOOKKEEPING_KEYS = ['rawMd', 'importedFrom', 'sourceHash'];

/** 剥离 metadata 里的 UI 簿记键（rawMd/importedFrom/sourceHash），只保留文档 metadata。 */
function stripMetadataBookkeeping(metadata: Record<string, any> | undefined): Record<string, any> {
  const result = { ...(metadata || {}) };
  for (const key of METADATA_BOOKKEEPING_KEYS) delete result[key];
  return result;
}

/** 提取 metadata 里的来源簿记键（importedFrom/sourceHash），供模式切换时保留来源信息。 */
function pickMetadataSource(metadata: Record<string, any> | undefined): Record<string, any> {
  const result: Record<string, any> = {};
  if (metadata?.importedFrom) result.importedFrom = metadata.importedFrom;
  if (metadata?.sourceHash) result.sourceHash = metadata.sourceHash;
  return result;
}

/** 用文档字段（name/description/普通标签/metadata + 正文）重序列化生成完整 md（frontmatter 不含系统属性）。 */
function buildSkillMarkdown(fields: {
  name: string;
  description: string;
  tags: string[];
  metadata: Record<string, any>;
  content: string;
}): string {
  const lines: string[] = ['---'];
  lines.push(`name: ${yamlScalar(fields.name)}`);
  lines.push(`description: ${yamlScalar(fields.description)}`);
  if (fields.tags.length) {
    lines.push('tags:');
    fields.tags.forEach((t) => lines.push(`  - ${yamlScalar(t)}`));
  }
  const meta = stripMetadataBookkeeping(fields.metadata);
  if (Object.keys(meta).length) {
    lines.push('metadata:');
    lines.push(yamlSerialize(meta, 1));
  }
  lines.push('---');
  const frontmatter = lines.join('\n');
  const body = String(fields.content || '').trim();
  return body ? `${frontmatter}\n\n${body}\n` : `${frontmatter}\n`;
}

const ActivationTagsEditor: React.FC<{ value: string[]; onChange: (tags: string[]) => void }> = ({ value, onChange }) => {
  const [activation, setActivation] = useState<ActivationTagDraft[]>([]);
  const lastEmittedRef = useRef<string>('');

  useEffect(() => {
    const key = JSON.stringify(value);
    if (key === lastEmittedRef.current) return;
    setActivation(parseActivationTags(value));
  }, [value]);

  const emit = (nextActivation: ActivationTagDraft[]) => {
    const joined = serializeActivationTags(nextActivation);
    lastEmittedRef.current = JSON.stringify(joined);
    onChange(joined);
  };

  const updateActivation = (index: number, patch: Partial<ActivationTagDraft>) => {
    const next = activation.map((t, i) => (i === index ? { ...t, ...patch } : t));
    setActivation(next);
    emit(next);
  };

  const removeActivation = (index: number) => {
    const next = activation.filter((_, i) => i !== index);
    setActivation(next);
    emit(next);
  };

  const addActivation = () => {
    const next = [...activation, { level: '1', label: '', rule: 'must' }];
    setActivation(next);
    emit(next);
  };

  return (
    <div className="space-y-2">
      {activation.length === 0 && <p className="text-xs text-muted-foreground">暂无激活标签</p>}
      {activation.map((tag, index) => (
        <div key={index} className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            value={tag.level}
            onChange={(e) => updateActivation(index, { level: e.target.value })}
            placeholder="层级"
            className="w-16 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          />
          <input
            value={tag.label}
            onChange={(e) => updateActivation(index, { label: e.target.value })}
            placeholder="label 关键词"
            className="flex-1 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          />
          <select
            value={tag.rule}
            onChange={(e) => updateActivation(index, { rule: e.target.value })}
            className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          >
            {ACTIVATION_RULES.map((rule) => <option key={rule} value={rule}>{rule}</option>)}
          </select>
          <button type="button" onClick={() => removeActivation(index)} className="rounded p-1 text-destructive hover:bg-destructive/10" aria-label="删除激活标签">
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
      ))}

      <Button variant="secondary" size="sm" onClick={addActivation}>+ 添加激活标签</Button>
    </div>
  );
};

const PlainTagsEditor: React.FC<{ value: string[]; onChange: (tags: string[]) => void }> = ({ value, onChange }) => {
  const [text, setText] = useState('');
  const lastValueRef = useRef<string>('');

  useEffect(() => {
    const key = JSON.stringify(value || []);
    if (key === lastValueRef.current) return;
    setText((value || []).join(', '));
  }, [value]);

  const handleChange = (next: string) => {
    setText(next);
    const tags = next.split(',').map((s) => s.trim()).filter(Boolean);
    lastValueRef.current = JSON.stringify(tags);
    onChange(tags);
  };

  return (
    <input
      value={text}
      onChange={(e) => handleChange(e.target.value)}
      className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground"
      placeholder="逗号分隔普通标签（如 meeting,discussion）"
    />
  );
};

const MetadataEditor: React.FC<{ value: Record<string, any>; onChange: (metadata: Record<string, any>) => void }> = ({ value, onChange }) => {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const lastValueRef = useRef<string>('');

  useEffect(() => {
    const key = JSON.stringify(stripMetadataBookkeeping(value));
    if (key === lastValueRef.current) return;
    setText(JSON.stringify(stripMetadataBookkeeping(value), null, 2));
  }, [value]);

  const handleChange = (next: string) => {
    setText(next);
    if (!next.trim()) {
      lastValueRef.current = JSON.stringify({});
      setError('');
      onChange({});
      return;
    }
    try {
      const parsed = JSON.parse(next);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        lastValueRef.current = JSON.stringify(parsed);
        setError('');
        onChange(parsed);
      } else {
        setError('metadata 必须是 JSON 对象');
      }
    } catch {
      setError('JSON 解析失败');
    }
  };

  return (
    <div>
      <textarea
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        rows={5}
        className="w-full rounded-md border border-border bg-card p-3 font-mono text-xs text-foreground"
        placeholder='{"author":"opencode","version":"0.1.0"}'
      />
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
};

const SkillSeedChangesDialog: React.FC<{
  open: boolean;
  changes: SkillDocChange[];
  scanned: number;
  unchanged: number;
  selectedSlugs: string[];
  loading: boolean;
  onChangeSelected: (slugs: string[]) => void;
  onClose: () => void;
  onConfirm: () => void;
}> = ({ open, changes, scanned, unchanged, selectedSlugs, loading, onChangeSelected, onClose, onConfirm }) => {
  if (!open) return null;
  const selected = new Set(selectedSlugs);
  const allSelected = changes.length > 0 && selectedSlugs.length === changes.length;

  const toggle = (slug: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(slug);
    else next.delete(slug);
    onChangeSelected(changes.map((item) => item.slug).filter((item) => next.has(item)));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="检测 Skills 变更">
      <div className="flex max-h-[85%] w-full max-w-3xl flex-col rounded-lg bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h3 className="text-lg font-semibold text-foreground">检测 Skills</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              扫描 {scanned} 个 seed skill，{unchanged} 个已是最新，{changes.length} 个待同步
            </p>
          </div>
          <button onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="关闭">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-border px-6 py-3">
          <label className="inline-flex items-center text-sm text-foreground">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(e) => onChangeSelected(e.target.checked ? changes.map((item) => item.slug) : [])}
              className="h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500"
            />
            <span className="ml-2">全选</span>
          </label>
          <p className="text-xs text-muted-foreground">同步会覆盖系统中同名 skill 的正文与元数据</p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-3">
          <div className="space-y-2">
            {changes.map((item) => (
              <label key={item.slug} className="flex items-start gap-3 rounded-md border border-border px-3 py-2 hover:bg-muted">
                <input
                  type="checkbox"
                  checked={selected.has(item.slug)}
                  onChange={(e) => toggle(item.slug, e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-input text-primary-600 focus:ring-primary-500"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{item.name}</span>
                    <Badge variant={item.changeType === 'new' ? 'info' : 'warning'}>
                      {item.changeType === 'new' ? '新增' : '更新'}
                    </Badge>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{item.fileName}</span>
                  {item.changedFields.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {item.changedFields.map((field) => (
                        <span key={field} className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          {CHANGED_FIELD_LABELS[field] || field}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-6 py-3">
          <Button variant="secondary" onClick={onClose}>取消</Button>
          <Button variant="primary" loading={loading} disabled={selectedSlugs.length === 0} onClick={onConfirm}>
            同步 {selectedSlugs.length} 项
          </Button>
        </div>
      </div>
    </div>
  );
};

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

  const [pendingChanges, setPendingChanges] = useState<{ changes: SkillDocChange[]; scanned: number; unchanged: number } | null>(null);
  const [selectedChangeSlugs, setSelectedChangeSlugs] = useState<string[]>([]);

  const [deleteTarget, setDeleteTarget] = useState<Skill | null>(null);
  const [lifecycleAction, setLifecycleAction] = useState<{ skill: Skill; action: 'promote' | 'reject' | 'deprecate' } | null>(null);

  const sort = useMemo(() => {
    const [field, order] = sortValue.split(':') as [SortField, SortOrder];
    return { field, order };
  }, [sortValue]);

  const { data: agents = [] } = useQuery('agents', () => agentService.getAgents());
  const { data: roles = [] } = useQuery('agent-roles', () => agentService.getRoles('all'));
  const { data: projects = [] } = useQuery('projects', () => projectService.getProjects());
  const { data: allSkillAgents = {} } = useQuery('all-skill-agents', () => skillService.getAllSkillAgents());

  const roleNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const role of roles as Array<{ id: string; code: string; name: string }>) {
      if (role.id) map.set(role.id, role.name);
      if (role.code) map.set(role.code, role.name);
    }
    return map;
  }, [roles]);

  const { data: skillsPagedRaw, isLoading: skillsLoading, isError: skillsError, error: skillsErrorDetail, refetch: refetchSkills } = useQuery(
    ['skills-paged', statusFilter, projectFilter, debouncedSearchKeyword, currentPage, pageSize, sort.field, sort.order],
    () => skillService.getSkillsPaged({
      status: statusFilter || undefined,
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
  const hasActiveSkillFilters = Boolean(statusFilter || projectFilter || searchKeyword.trim());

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
  }, [statusFilter, projectFilter, debouncedSearchKeyword, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (projectFilter) params.set('projectId', projectFilter);
    if (searchKeyword.trim()) params.set('search', searchKeyword.trim());
    if (currentPage > 1) params.set('page', String(currentPage));
    if (pageSize !== 10) params.set('pageSize', String(pageSize));
    const next = params.toString();
    if (next !== searchParams.toString()) setSearchParams(params, { replace: true });
  }, [statusFilter, projectFilter, searchKeyword, currentPage, pageSize, searchParams, setSearchParams]);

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

  const assignSkillMutation = useMutation(
    ({ skillId, agentId, enabled }: { skillId: string; agentId: string; enabled: boolean }) =>
      skillService.assignSkillToAgent({ agentId, skillId, enabled }),
    {
      onSuccess: (_result, variables) => {
        queryClient.invalidateQueries('all-skill-agents');
        queryClient.invalidateQueries(['skill-detail', variables.skillId]);
        showToast('success', variables.enabled ? '已绑定' : '已解绑');
      },
      onError: (error) => {
        const message = (error as any)?.response?.data?.message || (error as Error).message || '绑定操作失败，请稍后重试';
        showToast('error', message);
      },
    },
  );

  const detectChangesMutation = useMutation(skillService.detectDocChanges, {
    onSuccess: (result) => {
      if (!result.changes.length) {
        showToast('success', 'seed skills 已是最新');
        return;
      }
      setPendingChanges({ changes: result.changes, scanned: result.scanned, unchanged: result.unchanged });
      setSelectedChangeSlugs(result.changes.map((item) => item.slug));
    },
    onError: (error) => {
      const message = (error as any)?.response?.data?.message || (error as Error).message || '检测失败，请稍后重试';
      showToast('error', message);
    },
  });

  const syncDocsMutation = useMutation((slugs: string[]) => skillService.syncDocs(slugs), {
    onSuccess: (result) => {
      showToast('success', `同步完成：新增 ${result.inserted}，更新 ${result.updated}，跳过 ${result.skipped}，失败 ${result.failed}`);
      queryClient.invalidateQueries('skills-paged');
      queryClient.invalidateQueries('skills-all');
      queryClient.invalidateQueries('all-skill-agents');
      setPendingChanges(null);
      setSelectedChangeSlugs([]);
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
          <Button variant="secondary" onClick={() => detectChangesMutation.mutate()} loading={detectChangesMutation.isLoading}>
            <ArrowPathIcon className="h-4 w-4" />
            检测 Skills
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
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground"
            >
              <option value="">全部状态</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>{statusLabelMap[status]}</option>
              ))}
            </select>
            <input
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground"
              placeholder="搜索 name/description/tags"
            />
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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => { setActiveSkillId(skill.id); setActiveTab('detail'); }}
                        className="font-medium text-foreground hover:text-primary"
                      >
                        {skill.name}
                      </button>
                      {skill.builtinForAllBots && (
                        <span title="全员 bot 默认内置：所有 bot（含专属助理）创建/seed 导入时自动绑定并默认激活">
                          <Badge variant="info">全员内置</Badge>
                        </span>
                      )}
                      {skill.deployToExecutor && (
                        <span title="部署执行器：Rock 部署绑定了该 skill 的 bot 时，安装到执行器 skill 目录">
                          <Badge variant="warning">部署执行器</Badge>
                        </span>
                      )}
                    </div>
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
                        title="编辑"
                        aria-label="编辑"
                      >
                        <PencilSquareIcon className="h-4 w-4" />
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
        roleNameMap={roleNameMap}
        onClose={() => setActiveSkillId(null)}
        onSave={async (updates) => {
          if (!activeSkillId) return;
          await updateSkillMutation.mutateAsync({ id: activeSkillId, updates });
        }}
        onLifecycle={(action) => {
          if (!activeSkillDetail) return;
          setLifecycleAction({ skill: activeSkillDetail, action });
        }}
        onToggleBinding={(agentId, enabled) => {
          if (!activeSkillId) return;
          assignSkillMutation.mutate({ skillId: activeSkillId, agentId, enabled });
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

      <SkillSeedChangesDialog
        open={!!pendingChanges}
        changes={pendingChanges?.changes || []}
        scanned={pendingChanges?.scanned || 0}
        unchanged={pendingChanges?.unchanged || 0}
        selectedSlugs={selectedChangeSlugs}
        loading={syncDocsMutation.isLoading}
        onChangeSelected={setSelectedChangeSlugs}
        onClose={() => { setPendingChanges(null); setSelectedChangeSlugs([]); }}
        onConfirm={() => syncDocsMutation.mutate(selectedChangeSlugs)}
      />
    </div>
  );
};

interface AgentRef {
  id: string;
  name: string;
  roleId?: string;
  projectId?: string;
}

const SkillDetailDrawer: React.FC<{
  open: boolean;
  skill: Skill | null;
  loading: boolean;
  agents: AgentRef[];
  projects: Project[];
  activeTab: 'detail' | 'binding';
  onChangeTab: (tab: 'detail' | 'binding') => void;
  skillAgentsData: Array<{ agentId: string; agentName: string }>;
  saving: boolean;
  roleNameMap: Map<string, string>;
  onClose: () => void;
  onSave: (updates: Partial<Skill>) => Promise<void>;
  onLifecycle: (action: 'promote' | 'reject' | 'deprecate') => void;
  onToggleBinding: (agentId: string, enabled: boolean) => void;
}> = ({
  open, skill, loading, agents, projects, activeTab, onChangeTab, skillAgentsData, saving, roleNameMap, onClose, onSave, onLifecycle, onToggleBinding,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [saveError, setSaveError] = useState('');
  const [form, setForm] = useState<SkillFormPayload>({
    name: '', description: '', tags: [], activationTags: [], status: 'active', content: '', metadata: {},
    builtinForAllBots: false, deployToExecutor: false,
  });
  const [fullMd, setFullMd] = useState('');
  const [docMode, setDocMode] = useState<'full' | 'body'>('full');

  const [agentSearch, setAgentSearch] = useState('');
  const [agentRoleFilter, setAgentRoleFilter] = useState('');
  const [agentProjectFilter, setAgentProjectFilter] = useState('');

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
      tags: skill.tags || [],
      activationTags: (skill as any).activationTags || [],
      projectId: skill.projectId || '',
      status: skill.status,
      content: skill.content || '',
      metadata: skill.metadata || {},
      builtinForAllBots: skill.builtinForAllBots === true,
      deployToExecutor: skill.deployToExecutor === true,
    });
    const rawMd = (skill.metadata as any)?.rawMd;
    setFullMd(
      rawMd
        ? String(rawMd)
        : buildSkillMarkdown({
            name: skill.name,
            description: skill.description,
            tags: skill.tags || [],
            metadata: skill.metadata || {},
            content: skill.content || '',
          }),
    );
    setDocMode('full');
    setSaveError('');
  }, [skill?.id, skill]);

  const boundAgentIds = useMemo(() => new Set(skillAgentsData.map((item) => item.agentId)), [skillAgentsData]);
  const roleOptions = useMemo(() => Array.from(new Set(agents.map((a) => String(a.roleId || '').trim()).filter(Boolean))).sort(), [agents]);

  const filteredAgents = useMemo(() => {
    const q = agentSearch.trim().toLowerCase();
    return agents.filter((agent) => {
      if (q && !String(agent.name || '').toLowerCase().includes(q)) return false;
      if (agentRoleFilter && String(agent.roleId || '') !== agentRoleFilter) return false;
      if (agentProjectFilter === 'global') {
        if (agent.projectId) return false;
      } else if (agentProjectFilter && String(agent.projectId || '') !== agentProjectFilter) {
        return false;
      }
      return true;
    });
  }, [agents, agentSearch, agentRoleFilter, agentProjectFilter]);

  const unboundAgents = filteredAgents.filter((agent) => !boundAgentIds.has(agent.id));
  const boundAgents = filteredAgents.filter((agent) => boundAgentIds.has(agent.id));

  const switchDocMode = async (mode: 'full' | 'body') => {
    if (mode === docMode) return;
    if (mode === 'full') {
      setFullMd(buildSkillMarkdown({
        name: form.name,
        description: form.description,
        tags: form.tags,
        metadata: form.metadata || {},
        content: form.content,
      }));
    } else {
      try {
        const parsed = await skillService.parseSkillDoc({ content: fullMd });
        setForm((prev) => ({
          ...prev,
          name: parsed.name || prev.name,
          description: parsed.description || prev.description,
          tags: parsed.tags || [],
          content: parsed.content || '',
          metadata: { ...(parsed.metadata || {}), ...pickMetadataSource(prev.metadata) },
        }));
      } catch {
        const { body } = splitMd(fullMd);
        setForm((prev) => ({ ...prev, content: body }));
      }
    }
    setDocMode(mode);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Skill 编辑抽屉">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="absolute right-0 top-0 h-full w-[80%] overflow-y-auto bg-card p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground">Skill 编辑</h3>
          <button ref={closeButtonRef} onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="关闭编辑抽屉">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex items-center gap-2 border-b border-border pb-3">
          <button onClick={() => onChangeTab('detail')} className={`rounded-md px-3 py-1.5 text-sm ${activeTab === 'detail' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'}`}>编辑</button>
          <button onClick={() => onChangeTab('binding')} className={`rounded-md px-3 py-1.5 text-sm ${activeTab === 'binding' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'}`}>Agent 绑定</button>
        </div>

        {loading || !skill ? (
          <div className="py-12 text-center text-sm text-muted-foreground">加载中...</div>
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
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-medium text-muted-foreground">文档</label>
                  <div className="flex items-center gap-1 rounded-md border border-border bg-muted/40 p-0.5">
                    <button
                      type="button"
                      onClick={() => switchDocMode('full')}
                      className={`rounded px-2.5 py-1 text-xs ${docMode === 'full' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                      全文
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDocMode('body')}
                      className={`rounded px-2.5 py-1 text-xs ${docMode === 'body' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                      正文
                    </button>
                  </div>
                </div>
                {docMode === 'full' ? (
                  <textarea
                    value={fullMd}
                    onChange={(e) => setFullMd(e.target.value)}
                    className="min-h-[440px] w-full flex-1 rounded-md border border-border bg-card p-3 font-mono text-sm text-foreground"
                    placeholder="Markdown 完整文档（frontmatter + 正文）"
                  />
                ) : (
                  <div className="flex flex-col space-y-3">
                    <MarkdownEditor
                      value={form.content}
                      onChange={(content) => setForm({ ...form, content })}
                      height={320}
                    />
                    <div className="space-y-3 rounded-md border border-border bg-muted/30 p-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">名称</label>
                        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" placeholder="skill 名称" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">描述</label>
                        <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" rows={3} placeholder="描述" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">普通标签</label>
                        <PlainTagsEditor value={form.tags} onChange={(tags) => setForm({ ...form, tags })} />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">metadata（JSON）</label>
                        <MetadataEditor value={form.metadata || {}} onChange={(metadata) => setForm({ ...form, metadata })} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">项目</label>
                  <select value={form.projectId || ''} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                    <option value="">全局</option>
                    {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">状态</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Skill['status'] })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                    {statusOptions.map((status) => <option key={status} value={status}>{statusLabelMap[status]}</option>)}
                  </select>
                </div>
                <DeveloperFlagsEditor
                  values={{ builtinForAllBots: form.builtinForAllBots, deployToExecutor: form.deployToExecutor }}
                  activationTags={form.activationTags}
                  onChange={(patch) => setForm({ ...form, ...patch })}
                  onActivationTagsChange={(activationTags) => setForm({ ...form, activationTags })}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                variant="primary"
                loading={saving}
                onClick={async () => {
                  if (!skill) return;
                  setSaveError('');
                  try {
                    const bookkeeping = {
                      ...(form.metadata?.importedFrom ? { importedFrom: form.metadata.importedFrom } : {}),
                      ...(form.metadata?.sourceHash ? { sourceHash: form.metadata.sourceHash } : {}),
                    };
                    let docPayload: Partial<Skill>;
                    if (docMode === 'full') {
                      if (!fullMd.trim()) { setSaveError('全文内容不能为空'); return; }
                      const parsed = await skillService.parseSkillDoc({ content: fullMd });
                      const name = (parsed.name || '').trim();
                      const description = (parsed.description || '').trim();
                      if (!name || !description) { setSaveError('frontmatter 的 name/description 必填'); return; }
                      docPayload = {
                        name,
                        description,
                        tags: parsed.tags || [],
                        content: parsed.content || '',
                        metadata: { ...(parsed.metadata || {}), rawMd: fullMd, ...bookkeeping },
                      };
                    } else {
                      if (!form.name.trim() || !form.description.trim()) { setSaveError('名称和描述必填'); return; }
                      const content = form.content || '';
                      const finalRawMd = buildSkillMarkdown({
                        name: form.name.trim(),
                        description: form.description.trim(),
                        tags: form.tags,
                        metadata: form.metadata || {},
                        content,
                      });
                      docPayload = {
                        name: form.name.trim(),
                        description: form.description.trim(),
                        tags: form.tags,
                        content,
                        metadata: { ...stripMetadataBookkeeping(form.metadata), rawMd: finalRawMd, ...bookkeeping },
                      };
                    }
                    await onSave({
                      ...docPayload,
                      projectId: form.projectId || undefined,
                      status: form.status,
                      activationTags: form.activationTags,
                      builtinForAllBots: form.builtinForAllBots,
                      deployToExecutor: form.deployToExecutor,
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
            <div className="flex flex-wrap gap-2">
              <input
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                placeholder="搜索 Agent"
                className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground"
              />
              <select value={agentRoleFilter} onChange={(e) => setAgentRoleFilter(e.target.value)} className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground">
                <option value="">全部角色</option>
                {roleOptions.map((role) => <option key={role} value={role}>{roleNameMap.get(role) || role}</option>)}
              </select>
              <select value={agentProjectFilter} onChange={(e) => setAgentProjectFilter(e.target.value)} className="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground">
                <option value="">全部项目</option>
                <option value="global">全局</option>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-medium text-foreground">未绑定（{unboundAgents.length}）</p>
                <div className="max-h-[420px] space-y-1 overflow-y-auto rounded-md border border-border p-2">
                  {unboundAgents.map((agent) => (
                    <div key={agent.id} className="flex items-center justify-between rounded-md px-2 py-2 hover:bg-muted">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-foreground">{agent.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{roleNameMap.get(agent.roleId || '') || agent.roleId || '—'}{agent.projectId ? ` · ${projects.find((p) => p.id === agent.projectId)?.name || agent.projectId}` : ' · 全局'}</p>
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => onToggleBinding(agent.id, true)}>绑定</Button>
                    </div>
                  ))}
                  {unboundAgents.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">暂无可绑定的 Agent</p>}
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-medium text-foreground">已绑定（{boundAgents.length}）</p>
                <div className="max-h-[420px] space-y-1 overflow-y-auto rounded-md border border-border p-2">
                  {boundAgents.map((agent) => (
                    <div key={agent.id} className="flex items-center justify-between rounded-md px-2 py-2 hover:bg-muted">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-foreground">{agent.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{roleNameMap.get(agent.roleId || '') || agent.roleId || '—'}{agent.projectId ? ` · ${projects.find((p) => p.id === agent.projectId)?.name || agent.projectId}` : ' · 全局'}</p>
                      </div>
                      <Button variant="danger" size="sm" onClick={() => onToggleBinding(agent.id, false)}>解绑</Button>
                    </div>
                  ))}
                  {boundAgents.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">暂无已绑定 Agent</p>}
                </div>
              </div>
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
    name: '', description: '', tags: [], activationTags: [], status: 'active', content: '', metadata: {},
    builtinForAllBots: false, deployToExecutor: false,
  });
  const [rawMd, setRawMd] = useState('');
  const [docMode, setDocMode] = useState<'full' | 'body'>('full');
  const [submitting, setSubmitting] = useState(false);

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
    setRawMd('');
    setForm({ name: '', description: '', tags: [], activationTags: [], status: 'active', content: '', metadata: {}, builtinForAllBots: false, deployToExecutor: false });
    setDocMode('full');
    setSelectedScene('');
    setSelectedRole('');
  }, [open]);

  useEffect(() => {
    if (!promptFilters) return;
    setScenes(Array.isArray(promptFilters.scenes) ? promptFilters.scenes : []);
    setSceneRoleMap(promptFilters.sceneRoleMap || {});
  }, [promptFilters]);

  if (!open) return null;

  const applyParsed = (parsed: { name?: string; description?: string; tags?: string[]; metadata?: Record<string, any>; content?: string; sourceHash: string; raw?: string }, sourceMeta: Record<string, any>) => {
    setForm((prev) => ({
      ...prev,
      name: parsed.name || prev.name,
      description: parsed.description || prev.description,
      tags: parsed.tags || prev.tags,
      content: parsed.content || prev.content,
      metadata: parsed.metadata || {},
    }));
    setRawMd(parsed.raw || parsed.content || '');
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

  const switchDocMode = async (mode: 'full' | 'body') => {
    if (mode === docMode) return;
    if (mode === 'full') {
      setRawMd(buildSkillMarkdown({
        name: form.name,
        description: form.description,
        tags: form.tags,
        metadata: form.metadata || {},
        content: form.content,
      }));
    } else {
      try {
        const parsed = await skillService.parseSkillDoc({ content: rawMd });
        setForm((prev) => ({
          ...prev,
          name: parsed.name || prev.name,
          description: parsed.description || prev.description,
          tags: parsed.tags || [],
          content: parsed.content || '',
          metadata: { ...(parsed.metadata || {}), ...pickMetadataSource(prev.metadata) },
        }));
      } catch {
        const { body } = splitMd(rawMd);
        setForm((prev) => ({ ...prev, content: body }));
      }
    }
    setDocMode(mode);
  };

  const handleSubmit = async () => {
    setParseError('');
    const bookkeeping = importedFrom
      ? { importedFrom: { ...importedFrom, sourceHash, importedAt: new Date().toISOString() } }
      : {};
    if (docMode === 'full') {
      if (!rawMd.trim()) { setParseError('全文内容不能为空'); return; }
      setSubmitting(true);
      try {
        const parsed = await skillService.parseSkillDoc({ content: rawMd });
        const name = (parsed.name || '').trim() || 'untitled';
        const description = (parsed.description || '').trim() || name;
        onSubmit({
          ...form,
          name,
          description,
          projectId: form.projectId || undefined,
          tags: parsed.tags || [],
          activationTags: form.activationTags,
          content: parsed.content || '',
          metadata: { ...(parsed.metadata || {}), rawMd, ...bookkeeping },
        });
      } catch (e) {
        setParseError((e as any)?.response?.data?.message || (e as Error).message || '解析失败');
      } finally {
        setSubmitting(false);
      }
      return;
    }
    if (!form.name.trim() || !form.description.trim()) { setParseError('名称和描述必填'); return; }
    const finalRawMd = buildSkillMarkdown({
      name: form.name.trim(),
      description: form.description.trim(),
      tags: form.tags,
      metadata: form.metadata || {},
      content: form.content || '',
    });
    onSubmit({
      ...form,
      name: form.name.trim(),
      description: form.description.trim(),
      projectId: form.projectId || undefined,
      tags: form.tags,
      activationTags: form.activationTags,
      content: form.content || '',
      metadata: { ...stripMetadataBookkeeping(form.metadata), rawMd: finalRawMd, ...bookkeeping },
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
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-medium text-muted-foreground">文档编辑</label>
                  <div className="flex items-center gap-1 rounded-md border border-border bg-muted/40 p-0.5">
                    <button
                      type="button"
                      onClick={() => switchDocMode('full')}
                      className={`rounded px-2.5 py-1 text-xs ${docMode === 'full' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                      全文
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDocMode('body')}
                      className={`rounded px-2.5 py-1 text-xs ${docMode === 'body' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                      正文
                    </button>
                  </div>
                </div>
                {docMode === 'full' ? (
                  <textarea
                    value={rawMd}
                    onChange={(e) => setRawMd(e.target.value)}
                    className="min-h-[60vh] w-full flex-1 rounded-md border border-border bg-card p-3 font-mono text-sm text-foreground"
                    placeholder="Markdown 完整文档"
                  />
                ) : (
                  <div className="flex flex-col space-y-3">
                    <MarkdownEditor
                      value={form.content}
                      onChange={(content) => setForm({ ...form, content })}
                      height={360}
                    />
                    <div className="space-y-3 rounded-md border border-border bg-muted/30 p-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">名称 *</label>
                        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" placeholder="skill 名称" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">描述 *</label>
                        <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground" rows={3} placeholder="描述" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">普通标签</label>
                        <PlainTagsEditor value={form.tags} onChange={(tags) => setForm({ ...form, tags })} />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-foreground">metadata（JSON）</label>
                        <MetadataEditor value={form.metadata || {}} onChange={(metadata) => setForm({ ...form, metadata })} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">项目</label>
                  <select value={form.projectId || ''} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                    <option value="">全局</option>
                    {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">状态</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Skill['status'] })} className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
                    {statusOptions.map((status) => <option key={status} value={status}>{statusLabelMap[status]}</option>)}
                  </select>
                </div>
                <DeveloperFlagsEditor
                  values={{ builtinForAllBots: form.builtinForAllBots, deployToExecutor: form.deployToExecutor }}
                  activationTags={form.activationTags}
                  onChange={(patch) => setForm({ ...form, ...patch })}
                  onActivationTagsChange={(activationTags) => setForm({ ...form, activationTags })}
                />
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
            <Button variant="primary" loading={loading || submitting} onClick={handleSubmit}>创建 Skill</Button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Skills;
