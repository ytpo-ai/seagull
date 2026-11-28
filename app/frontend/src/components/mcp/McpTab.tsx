import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { PlusIcon, PencilIcon, TrashIcon, ArrowPathIcon, PlayIcon } from '@heroicons/react/24/outline';
import { mcpService, McpClientServer, McpClientServerInput, McpDiscoveredTool, McpTransport } from '../../services/mcpService';
import { Badge, BadgeVariant } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Sheet } from '../ui/Sheet';
import { Textarea } from '../ui/Textarea';

const TRANSPORT_OPTIONS: Array<{ value: McpTransport; label: string }> = [
  { value: 'streamable-http', label: 'Streamable HTTP' },
  { value: 'sse', label: 'SSE' },
  { value: 'stdio', label: 'stdio' },
];

const TRANSPORT_LABELS: Record<McpTransport, string> = {
  'streamable-http': 'Streamable HTTP',
  sse: 'SSE',
  stdio: 'stdio',
};

const STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  connected: { label: '已连接', variant: 'success' },
  disconnected: { label: '未连接', variant: 'neutral' },
  error: { label: '异常', variant: 'error' },
  unknown: { label: '未测试', variant: 'muted' },
};

interface HeaderRow {
  key: string;
  value: string;
}

interface FormState {
  name: string;
  transport: McpTransport;
  url: string;
  command: string;
  args: string;
  env: string;
  authorization: string;
  customHeaders: HeaderRow[];
  enabled: boolean;
}

const emptyForm: FormState = {
  name: '',
  transport: 'streamable-http',
  url: '',
  command: '',
  args: '',
  env: '',
  authorization: '',
  customHeaders: [],
  enabled: true,
};

function parseArgs(raw: string): string[] {
  return raw
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseEnv(raw: string): Record<string, string> | undefined {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    result[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return Object.keys(result).length ? result : undefined;
}

function buildInput(form: FormState): McpClientServerInput {
  const headers: Record<string, string> = {};
  for (const row of form.customHeaders) {
    const key = row.key.trim();
    if (key) headers[key] = row.value;
  }
  // Authorization 字段优先：自定义列表里重名 key 会被这里的显式字段覆盖。
  if (form.authorization.trim()) headers.Authorization = form.authorization.trim();
  return {
    name: form.name.trim(),
    transport: form.transport,
    url: form.url.trim() || undefined,
    command: form.command.trim() || undefined,
    args: parseArgs(form.args),
    env: parseEnv(form.env),
    headers: Object.keys(headers).length ? headers : undefined,
    enabled: form.enabled,
  };
}

/** MCP 工具配置 Tab（工具管理页 /tools 内）：接入外部 MCP server 并发现动态工具。 */
export function McpTab() {
  const queryClient = useQueryClient();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<McpClientServer | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<McpClientServer | null>(null);
  const [previewServer, setPreviewServer] = useState<McpClientServer | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const { data: servers = [], isLoading, isError, refetch } = useQuery('mcp-client-servers', () =>
    mcpService.listServers(),
  );

  const saveMutation = useMutation(
    (input: McpClientServerInput) =>
      editing ? mcpService.updateServer(editing.id, input) : mcpService.createServer(input),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('mcp-client-servers');
        setSheetOpen(false);
      },
      onError: (error: any) => {
        setFormError(error?.message || '保存失败，请稍后重试');
      },
    },
  );

  const deleteMutation = useMutation((id: string) => mcpService.deleteServer(id), {
    onSuccess: () => {
      queryClient.invalidateQueries('mcp-client-servers');
      setDeleteTarget(null);
    },
  });

  const testMutation = useMutation((id: string) => mcpService.testConnection(id), {
    onSuccess: (result) => {
      setTestResult(result);
      queryClient.invalidateQueries('mcp-client-servers');
    },
  });

  const discoverMutation = useMutation((id: string) => mcpService.discover(id), {
    onSuccess: () => {
      queryClient.invalidateQueries('mcp-client-servers');
      queryClient.invalidateQueries(['mcp-client-tools', previewServer?.id]);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setTestResult(null);
    setSheetOpen(true);
  };

  const openEdit = (server: McpClientServer) => {
    setEditing(server);
    setForm({
      name: server.name,
      transport: server.transport,
      url: server.url || '',
      command: server.command || '',
      args: (server.args || []).join(' '),
      env: Object.entries(server.env || {})
        .map(([k, v]) => `${k}=${v}`)
        .join('\n'),
      authorization: '',
      customHeaders: [],
      enabled: server.enabled,
    });
    setFormError('');
    setTestResult(null);
    setSheetOpen(true);
  };

  const submit = () => {
    if (!form.name.trim()) {
      setFormError('名称必填');
      return;
    }
    if (form.transport !== 'stdio' && !form.url.trim()) {
      setFormError('Streamable HTTP / SSE 需填写 URL');
      return;
    }
    if (form.transport === 'stdio' && !form.command.trim()) {
      setFormError('stdio 需填写 command');
      return;
    }
    setFormError('');
    saveMutation.mutate(buildInput(form));
  };

  const statusMeta = (server: McpClientServer) => STATUS_META[server.lastStatus || 'unknown'] || STATUS_META.unknown;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">接入外部 MCP server，无需写代码即可扩展 Agent 工具</p>
        <Button variant="primary" onClick={openCreate}>
          <PlusIcon className="h-4 w-4" />
          添加 Server
        </Button>
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-sm text-muted-foreground">加载中…</div>
      ) : isError ? (
        <div className="py-12 text-center text-sm text-destructive">
          加载失败，请稍后重试
          <Button variant="secondary" size="sm" className="ml-3" onClick={() => refetch()}>
            重试
          </Button>
        </div>
      ) : servers.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground">暂无 MCP Server，点击右上角添加</div>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-2 font-medium">名称</th>
              <th className="py-2 font-medium">传输方式</th>
              <th className="py-2 font-medium">连接地址</th>
              <th className="py-2 font-medium">状态</th>
              <th className="py-2 font-medium">工具数</th>
              <th className="py-2 font-medium">鉴权</th>
              <th className="py-2 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {servers.map((server) => {
              const meta = statusMeta(server);
              return (
                <tr key={server.id} className="border-b last:border-0">
                  <td className="py-2">
                    <button
                      className="text-left font-medium text-foreground hover:underline"
                      onClick={() => setPreviewServer(server)}
                    >
                      {server.name}
                    </button>
                  </td>
                  <td className="py-2 text-muted-foreground">{TRANSPORT_LABELS[server.transport]}</td>
                  <td className="py-2 text-muted-foreground max-w-[16rem] truncate">
                    {server.transport === 'stdio' ? server.command : server.url}
                  </td>
                  <td className="py-2">
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                  </td>
                  <td className="py-2 text-muted-foreground">{server.discoveredToolCount || '—'}</td>
                  <td className="py-2 text-muted-foreground">{server.hasAuth ? '已配置' : '—'}</td>
                  <td className="py-2">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={testMutation.isLoading && testMutation.variables === server.id}
                        onClick={() => {
                          setTestResult(null);
                          testMutation.mutate(server.id);
                        }}
                        title="测试连接"
                      >
                        <PlayIcon className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={discoverMutation.isLoading && discoverMutation.variables === server.id}
                        onClick={() => discoverMutation.mutate(server.id)}
                        title="刷新工具"
                      >
                        <ArrowPathIcon className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openEdit(server)} title="编辑">
                        <PencilIcon className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(server)} title="删除">
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {testResult && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            testResult.ok ? 'border-success/30 text-success' : 'border-destructive/30 text-destructive'
          }`}
        >
          {testResult.message}
        </div>
      )}

      {/* 新建 / 编辑 Sheet */}
      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={editing ? '编辑 MCP Server' : '添加 MCP Server'}>
        <div className="space-y-4">
          <div>
            <label className="text-sm text-muted-foreground">名称 *</label>
            <Input
              className="mt-1"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="如 Slack"
            />
          </div>
          <div>
            <label className="text-sm text-muted-foreground">传输方式 *</label>
            <Select
              className="mt-1 w-full"
              value={form.transport}
              onChange={(e) => setForm({ ...form, transport: e.target.value as McpTransport })}
            >
              {TRANSPORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          {form.transport !== 'stdio' ? (
            <div>
              <label className="text-sm text-muted-foreground">URL *</label>
              <Input
                className="mt-1"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="http://localhost:8080/mcp"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="text-sm text-muted-foreground">command *</label>
                <Input
                  className="mt-1"
                  value={form.command}
                  onChange={(e) => setForm({ ...form, command: e.target.value })}
                  placeholder="npx -y @some/mcp-server"
                />
              </div>
              <div>
                <label className="text-sm text-muted-foreground">args（空格分隔，可选）</label>
                <Input
                  className="mt-1"
                  value={form.args}
                  onChange={(e) => setForm({ ...form, args: e.target.value })}
                  placeholder="--flag value"
                />
              </div>
              <div>
                <label className="text-sm text-muted-foreground">env（每行 KEY=VALUE，可选）</label>
                <Textarea
                  className="mt-1"
                  rows={4}
                  value={form.env}
                  onChange={(e) => setForm({ ...form, env: e.target.value })}
                  placeholder={'API_KEY=xxx\nOTHER=yyy'}
                />
              </div>
            </>
          )}

          <div>
            <label className="text-sm text-muted-foreground">
              Authorization 鉴权{editing?.hasAuth ? '（已配置，留空 = 不修改）' : ''}
            </label>
            <Input
              className="mt-1"
              type="password"
              value={form.authorization}
              onChange={(e) => setForm({ ...form, authorization: e.target.value })}
              placeholder="Bearer <token>"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-sm text-muted-foreground">
                其他 Headers{editing?.hasAuth ? '（已配置，留空 = 不修改）' : ''}
              </label>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setForm({ ...form, customHeaders: [...form.customHeaders, { key: '', value: '' }] })}
              >
                <PlusIcon className="h-4 w-4" />
                添加 Header
              </Button>
            </div>
            {form.customHeaders.map((row, index) => (
              <div key={index} className="mt-2 flex items-center gap-2">
                <Input
                  className="flex-1"
                  value={row.key}
                  onChange={(e) => {
                    const next = [...form.customHeaders];
                    next[index] = { ...row, key: e.target.value };
                    setForm({ ...form, customHeaders: next });
                  }}
                  placeholder="Header 名（如 x-consumer-api-key）"
                />
                <Input
                  className="flex-1"
                  type="password"
                  value={row.value}
                  onChange={(e) => {
                    const next = [...form.customHeaders];
                    next[index] = { ...row, value: e.target.value };
                    setForm({ ...form, customHeaders: next });
                  }}
                  placeholder="Header 值"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  title="删除"
                  onClick={() => setForm({ ...form, customHeaders: form.customHeaders.filter((_, i) => i !== index) })}
                >
                  <TrashIcon className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {form.customHeaders.length === 0 && (
              <p className="mt-1 text-xs text-muted-foreground">无自定义 Header，点击「添加 Header」补充（如 x-consumer-api-key）</p>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            />
            启用
          </label>

          {formError && <div className="text-sm text-destructive">{formError}</div>}
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setSheetOpen(false)}>
            取消
          </Button>
          <Button variant="primary" loading={saveMutation.isLoading} onClick={submit}>
            保存
          </Button>
        </div>
      </Sheet>

      {/* 工具预览 Sheet */}
      <ServerToolsSheet
        server={previewServer}
        onClose={() => setPreviewServer(null)}
        onDiscover={(id) => discoverMutation.mutate(id)}
        discovering={discoverMutation.isLoading}
      />

      {/* 删除确认 */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title="删除 MCP Server"
        description={`删除「${deleteTarget?.name}」后，该 server 的动态工具将不可用，确认删除？`}
        confirmText="删除"
        variant="danger"
        loading={deleteMutation.isLoading}
      />
    </div>
  );
}

function ServerToolsSheet({
  server,
  onClose,
  onDiscover,
  discovering,
}: {
  server: McpClientServer | null;
  onClose: () => void;
  onDiscover: (id: string) => void;
  discovering: boolean;
}) {
  const { data: tools = [], isLoading } = useQuery(
    ['mcp-client-tools', server?.id],
    () => mcpService.listTools(server!.id),
    { enabled: !!server },
  );

  return (
    <Sheet open={!!server} onClose={onClose} title={`工具预览：${server?.name || ''}`}>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">发现的外部工具（mcp.* 命名，可绑定到 Agent）</p>
          <Button
            variant="secondary"
            size="sm"
            loading={discovering}
            onClick={() => server && onDiscover(server.id)}
          >
            <ArrowPathIcon className="h-4 w-4" />
            刷新工具
          </Button>
        </div>

        {isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">加载中…</div>
        ) : tools.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">尚未发现工具，点击右上角「刷新工具」</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 font-medium">工具 ID</th>
                <th className="py-2 font-medium">描述</th>
              </tr>
            </thead>
            <tbody>
              {tools.map((tool: McpDiscoveredTool) => (
                <tr key={tool.toolId} className="border-b last:border-0">
                  <td className="py-2 font-mono text-foreground">{tool.toolId}</td>
                  <td className="py-2 text-muted-foreground">{tool.description || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Sheet>
  );
}
