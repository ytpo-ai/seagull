import { useEffect, useState } from 'react';
import {
  bootstrapService,
  BootstrapCommandType,
  BootstrapModelItem,
  BootstrapStatusResponse,
  BootstrapSummary,
  BootstrapTeamBot,
} from '../services/bootstrapService';

const STEPS: Array<{ key: string; command: BootstrapCommandType; title: string }> = [
  { key: 'admin', command: 'admin.init', title: '管理员账号' },
  { key: 'models', command: 'models.init', title: '模型库同步' },
  { key: 'channels', command: 'channels.init', title: '渠道初始化' },
  { key: 'roles-tools-bots', command: 'roles-tools-bots.init', title: '团队模版' },
  { key: 'onboarding-data', command: 'onboarding-data.init', title: 'Onboarding数据' },
];

/** 内置工具数量（与 BUILTIN_TOOLS 保持一致，供引导工作总结页展示；实际以 /bootstrap/summary 为准）。 */
const BUILTIN_TOOL_COUNT = 26;

function stepIndexFromStatus(status: BootstrapStatusResponse): number {
  const steps = status.steps || {};
  const idx = STEPS.findIndex(
    (s) => !steps[s.key] || !['done', 'skipped'].includes(String(steps[s.key]?.status)),
  );
  return idx === -1 ? STEPS.length - 1 : Math.max(0, idx);
}

const DEEPSEEK_DEFAULT_NAME = 'DeepSeek官方';
const DEEPSEEK_DEFAULT_MODEL_ID = 'deepseek/deepseek-flash';
const DEEPSEEK_DEFAULT_MODEL_NAME = 'DeepSeek V4.1 Flash 1017';
const DEEPSEEK_DEFAULT_PROVIDER = 'deepseek';

const WIRE_PROTOCOLS: Array<{ key: string; short: string }> = [
  { key: 'chat-completions', short: 'Chat' },
  { key: 'openai-responses', short: 'Responses' },
  { key: 'anthropic-messages', short: 'Messages' },
];

function defaultEndpoints(): Record<string, string> {
  return {
    'chat-completions': 'https://api.deepseek.com',
    'openai-responses': 'https://api.deepseek.com',
    'anthropic-messages': 'https://api.deepseek.com/anthropic',
  };
}

const TIER_LABELS: Record<string, string> = {
  core_kernel: '核心',
  manager: '管理者',
  executor: '执行者',
  intern: '实习生',
};

// ============================================================
// 渠道步骤：协议端点编辑器（与渠道编辑页一致：chat/responses/messages 三协议）
// ============================================================
const ProtocolEndpointsEditor: React.FC<{
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}> = ({ value, onChange }) => {
  const setBaseUrl = (protocol: string, baseUrl: string) => onChange({ ...value, [protocol]: baseUrl });
  const setUnsupported = (protocol: string, unsupported: boolean) => {
    const next = { ...value };
    if (unsupported) delete next[protocol];
    else next[protocol] = '';
    onChange(next);
  };

  return (
    <div className="space-y-2">
      {WIRE_PROTOCOLS.map((p) => {
        const unsupported = !(p.key in value);
        return (
          <div key={p.key} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2">
            <span className="w-20 shrink-0 rounded bg-gray-100 px-2 py-0.5 text-center text-xs text-gray-600">
              {p.short}
            </span>
            <input
              value={value[p.key] ?? ''}
              disabled={unsupported}
              onChange={(e) => setBaseUrl(p.key, e.target.value)}
              placeholder="https://…"
              className="min-w-0 flex-1 px-3 py-1.5 border border-gray-300 rounded-lg text-sm disabled:opacity-50"
            />
            <label className="inline-flex shrink-0 items-center gap-1.5 text-xs text-gray-500">
              <input
                type="checkbox"
                checked={unsupported}
                onChange={(e) => setUnsupported(p.key, e.target.checked)}
              />
              不支持
            </label>
          </div>
        );
      })}
    </div>
  );
};

// ============================================================
// 渠道步骤：默认模型选择（全量模型库搜索，单选，显示 模型名 + 模型ID）
// ============================================================
const DefaultModelPicker: React.FC<{
  value: { id: string; name: string; provider: string };
  onChange: (next: { id: string; name: string; provider: string }) => void;
}> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<BootstrapModelItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    bootstrapService
      .listModels({ keyword: debouncedSearch || undefined, page, pageSize })
      .then((res) => {
        if (!cancelled) {
          setItems(res.items || []);
          setTotal(res.total || 0);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, debouncedSearch, page]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm"
      >
        <span className="flex min-w-0 flex-col text-left">
          <span className="truncate text-sm">{value.name || value.id}</span>
          <span className="truncate font-mono text-xs text-gray-400">{value.id}</span>
        </span>
        <span className="text-gray-400">▾</span>
      </button>
      {open && (
        <div className="absolute z-10 mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-lg">
          <div className="p-2">
            <input
              autoFocus
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="搜索 模型ID/外部渠道/名称"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="max-h-56 divide-y divide-gray-100 overflow-y-auto">
            {loading && items.length === 0 && <p className="p-3 text-xs text-gray-500">搜索中…</p>}
            {!loading && items.length === 0 && <p className="p-3 text-xs text-gray-500">无匹配模型</p>}
            {items.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onChange({ id: m.id, name: m.name, provider: m.provider });
                  setOpen(false);
                }}
                className="flex w-full flex-col gap-0.5 px-3 py-2 text-left hover:bg-gray-50"
              >
                <span className="text-sm text-gray-800">{m.name}</span>
                <span className="font-mono text-xs text-gray-400">{m.id}</span>
              </button>
            ))}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 border-t border-gray-100 p-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-gray-200 px-2 py-1 text-xs text-gray-600 disabled:opacity-40"
              >
                上一页
              </button>
              <span className="text-xs text-gray-500">
                {page}/{totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-gray-200 px-2 py-1 text-xs text-gray-600 disabled:opacity-40"
              >
                下一页
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default function Setup({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<BootstrapStatusResponse | null>(null);
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [summary, setSummary] = useState<BootstrapSummary | null>(null);
  /** 正在异步轮询执行状态的步骤 key（团队模版/Onboarding 数据等耗时步骤）。 */
  const [pollingStep, setPollingStep] = useState<string | null>(null);
  /** 迁移执行中（seed manifest 版本落后时的一键重灌）。 */
  const [migrationRunning, setMigrationRunning] = useState(false);

  // 管理员
  const [email, setEmail] = useState('admin@seagull.dev');
  const [name, setName] = useState('Admin');
  const [password, setPassword] = useState('');

  // 模型同步进度
  const [modelProgress, setModelProgress] = useState<{
    status: 'idle' | 'running' | 'done' | 'failed';
    imported?: number;
    total?: number;
  }>({ status: 'idle' });

  // 渠道（DeepSeek 默认）
  const [channelName, setChannelName] = useState(DEEPSEEK_DEFAULT_NAME);
  const [channelEndpoints, setChannelEndpoints] = useState<Record<string, string>>(() => defaultEndpoints());
  const [channelApiKey, setChannelApiKey] = useState('');
  const [defaultModel, setDefaultModel] = useState<{ id: string; name: string; provider: string }>({
    id: DEEPSEEK_DEFAULT_MODEL_ID,
    name: DEEPSEEK_DEFAULT_MODEL_NAME,
    provider: DEEPSEEK_DEFAULT_PROVIDER,
  });

  // 团队模版
  const [team, setTeam] = useState<'software-team' | 'marketing-team'>('software-team');
  const [teamBots, setTeamBots] = useState<BootstrapTeamBot[]>([]);

  const refreshStatus = async () => {
    const next = await bootstrapService.getStatus();
    setStatus(next);
    return next;
  };

  useEffect(() => {
    refreshStatus()
      .then((next) => {
        if (next.status === 'ready') {
          onDone();
        } else {
          setStep(stepIndexFromStatus(next));
        }
      })
      .catch((e) => setError(e?.message || '获取初始化状态失败'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 模型同步：进入步骤即自动导入 + 进度展示 + 完成后 3 秒自动进入下一步
  useEffect(() => {
    if (step !== 1) return;
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let advanceTimer: ReturnType<typeof setTimeout> | undefined;

    const advance = () => {
      advanceTimer = setTimeout(() => {
        if (!cancelled) setStep(2);
      }, 5000);
    };

    const poll = async () => {
      const s = await bootstrapService.getStatus().catch(() => null);
      if (cancelled || !s) return;
      setStatus(s);
      const m = s.steps?.models;
      if (m?.status === 'done' || m?.status === 'skipped') {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = undefined;
        }
        setModelProgress({ status: 'done', imported: m.imported, total: m.total });
        advance();
      } else if (m?.status === 'failed') {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = undefined;
        }
        setModelProgress({ status: 'failed' });
        setError(m.error || '模型导入失败');
      } else {
        setModelProgress({ status: 'running', imported: m?.imported ?? 0, total: m?.total ?? 0 });
      }
    };

    (async () => {
      const s = await bootstrapService.getStatus().catch(() => null);
      if (cancelled || !s) return;
      setStatus(s);
      const m = s.steps?.models;
      if (m?.status === 'done' || m?.status === 'skipped') {
        setModelProgress({ status: 'done', imported: m.imported, total: m.total });
        advance();
        return;
      }
      setModelProgress({ status: 'running', imported: m?.imported ?? 0, total: m?.total ?? 0 });
      if (m?.status === 'running') {
        poll();
        pollTimer = setInterval(poll, 800);
        return;
      }
      try {
        await bootstrapService.dispatch('models.init', undefined);
        poll();
        pollTimer = setInterval(poll, 800);
      } catch (e) {
        if (!cancelled) {
          setModelProgress({ status: 'failed' });
          setError(e instanceof Error ? e.message : '模型导入触发失败');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (advanceTimer) clearTimeout(advanceTimer);
    };
  }, [step]);

  // 团队 bot 卡片
  useEffect(() => {
    if (step !== 3) return;
    let cancelled = false;
    bootstrapService
      .getTeamTemplate(team)
      .then((res) => {
        if (!cancelled) setTeamBots(res.bots || []);
      })
      .catch(() => {
        if (!cancelled) setTeamBots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [step, team]);

  const dispatchAndWait = async (
    command: BootstrapCommandType,
    payload: Record<string, unknown> | undefined,
    stepKey: string,
  ) => {
    setRunning(true);
    setError(null);
    try {
      await bootstrapService.dispatch(command, payload);
      // 轮询直至该步骤完成或失败
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const next = await bootstrapService.getStatus();
        setStatus(next);
        const st = next.steps?.[stepKey]?.status;
        if (st === 'done' || st === 'skipped') return;
        if (st === 'failed') throw new Error(next.steps?.[stepKey]?.error || '步骤执行失败');
      }
      throw new Error('步骤执行超时');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      setRunning(false);
    }
  };

  const next = () => {
    if (step < STEPS.length - 1) {
      setStep(step + 1);
    } else {
      setFinished(true);
    }
  };

  const stepDone = (key: string) => {
    const st = status?.steps?.[key]?.status;
    return st === 'done' || st === 'skipped';
  };

  // 耗时步骤（团队模版/Onboarding 数据）异步轮询：像模型库同步一样，不阻塞 UI、不设硬超时。
  useEffect(() => {
    if (!pollingStep) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const poll = async () => {
      const s = await bootstrapService.getStatus().catch(() => null);
      if (cancelled || !s) return;
      setStatus(s);
      const st = s.steps?.[pollingStep]?.status;
      if (st === 'done' || st === 'skipped') {
        if (timer) {
          clearInterval(timer);
          timer = undefined;
        }
        setPollingStep(null);
        setRunning(false);
        const idx = STEPS.findIndex((item) => item.key === pollingStep);
        if (idx >= 0 && idx < STEPS.length - 1) setStep(idx + 1);
        else setFinished(true);
      } else if (st === 'failed') {
        if (timer) {
          clearInterval(timer);
          timer = undefined;
        }
        setPollingStep(null);
        setRunning(false);
        setError(s.steps?.[pollingStep]?.error || '步骤执行失败');
      }
    };

    poll();
    timer = setInterval(poll, 1500);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [pollingStep]);

  const migrating = status?.status === 'migrating';
  const current = STEPS[step];

  // 迁移：下发 onboarding-data.init（worker 会重灌 seed skill/工具并回填版本号），
  // 随后轮询整体 status 直到 ready（不能用步骤状态判断，迁移前步骤已是 done）。
  const startMigration = async () => {
    setMigrationRunning(true);
    setError(null);
    try {
      await bootstrapService.dispatch('onboarding-data.init', undefined);
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const s = await bootstrapService.getStatus();
        setStatus(s);
        if (s.status === 'ready') {
          onDone();
          return;
        }
      }
      throw new Error('迁移超时，请刷新页面重试');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setMigrationRunning(false);
    }
  };

  const handleNext = async () => {
    try {
      if (step === 0) {
        await dispatchAndWait('admin.init', { email, name, password }, 'admin');
      } else if (step === 2) {
        if (!channelName.trim()) {
          setError('请填写渠道名称');
          return;
        }
        if (!Object.values(channelEndpoints).some((v) => v.trim())) {
          setError('请至少填写一个协议端点');
          return;
        }
        if (!channelApiKey.trim()) {
          setError('请填写 API Key');
          return;
        }
        if (!defaultModel.id) {
          setError('请选择默认模型');
          return;
        }
        await dispatchAndWait(
          'channels.init',
          { name: channelName, endpoints: channelEndpoints, apiKey: channelApiKey, defaultModelId: defaultModel.id },
          'channels',
        );
      } else if (step === 3) {
        // 团队模版耗时较长：改为异步轮询（与模型库同步一致），完成后自动进入下一步。
        setRunning(true);
        setError(null);
        await bootstrapService.dispatch('roles-tools-bots.init', { team });
        setPollingStep('roles-tools-bots');
        return;
      } else if (step === 4) {
        setRunning(true);
        setError(null);
        await bootstrapService.dispatch('onboarding-data.init', undefined);
        setPollingStep('onboarding-data');
        return;
      }
      next();
    } catch (e) {
      setRunning(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const stepBadge = (key: string, index: number) => {
    const done = stepDone(key);
    const active = index === step;
    return (
      <div
        key={key}
        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${
          done ? 'text-green-700 bg-green-50' : active ? 'text-blue-700 bg-blue-50 font-medium' : 'text-gray-400'
        }`}
      >
        <span className="w-5 h-5 rounded-full border flex items-center justify-center text-xs">
          {done ? '✓' : index + 1}
        </span>
        {STEPS[index].title}
      </div>
    );
  };

  // 引导完成页：拉取 seed 实际落地数量（bot/skill/tool 等），避免依赖前端预览态。
  useEffect(() => {
    if (!finished) return;
    let cancelled = false;
    bootstrapService
      .getSummary()
      .then((s) => {
        if (!cancelled) setSummary(s);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [finished]);

  const modelPercent = modelProgress.total
    ? Math.min(100, Math.round(((modelProgress.imported || 0) / modelProgress.total) * 100))
    : 0;

  if (finished) {
    const bots = summary?.bots ?? teamBots.length;
    const skills = summary?.skills ?? 0;
    const tools = summary?.tools ?? BUILTIN_TOOL_COUNT;
    const summaryItems = [
      '管理员账号初始化完成',
      '模型库内置完成',
      '渠道和模型设置完成',
      `内置 ${tools} 个工具`,
      `初始化 Bot 团队，${bots} 个 Bot`,
      `导入 ${skills} 个 skill`,
      'Onboarding 项目创建完成',
      'Onboarding 打卡任务创建完成',
    ];
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="w-full max-w-xl bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-600">
              ✓
            </span>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">引导工作已完成</h1>
              <p className="text-sm text-gray-500 mt-0.5">系统已完成以下初始化：</p>
            </div>
          </div>
          <ul className="mt-5 space-y-2.5">
            {summaryItems.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-gray-700">
                <span className="mt-0.5 shrink-0 text-green-600">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <button
            className="mt-6 w-full px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
            onClick={() => {
              window.location.href = '/login';
            }}
          >
            知晓，去登录
          </button>
        </div>
      </div>
    );
  }

  // 迁移分支：seed manifest 版本落后时，一键重灌 seed 数据并轮询至 ready。
  if (migrating) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="w-full max-w-xl bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              ↑
            </span>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">系统迁移</h1>
              <p className="text-sm text-gray-500 mt-0.5">
                检测到 seed 数据版本变化（v{status?.seedManifestVersion ?? '?'} → v{status?.currentManifestVersion}），请完成迁移以继续使用系统。
              </p>
            </div>
          </div>
          {error && <div className="mt-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}
          <button
            className="mt-6 w-full px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-40"
            disabled={migrationRunning}
            onClick={startMigration}
          >
            {migrationRunning ? '迁移中…' : '开始迁移'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <div className="w-2/3 max-w-5xl bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
        <div className="mb-6">
          <h1 className="text-xl font-semibold text-gray-900">系统初始化</h1>
          <p className="text-sm text-gray-500 mt-1">
            {migrating
              ? '检测到 seed 数据版本变化，请完成迁移以继续使用系统。'
              : '首次启动，请按步骤完成初始化。'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {STEPS.map((s, i) => stepBadge(s.key, i))}
        </div>

        {error && <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

        <div className="mb-6 min-h-[200px]">
          {step === 0 && (
            <div className="space-y-3">
              <h2 className="font-medium text-gray-800">设置管理员账号</h2>
              <input className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="邮箱" value={email} onChange={(e) => setEmail(e.target.value)} />
              <input className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="姓名" value={name} onChange={(e) => setName(e.target.value)} />
              <input className="w-full px-3 py-2 border rounded-lg text-sm" type="password" placeholder="密码（至少 6 位）" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <h2 className="font-medium text-gray-800">模型库同步</h2>
              {modelProgress.status === 'running' && (
                <div className="space-y-2">
                  <p className="text-sm text-gray-600">正在导入模型…</p>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-blue-600 h-2 rounded-full transition-all"
                      style={{ width: `${modelPercent}%` }}
                    />
                  </div>
                  <p className="text-xs text-gray-500">
                    导入 {modelProgress.imported || 0}/{modelProgress.total ?? '…'}
                  </p>
                </div>
              )}
              {modelProgress.status === 'done' && (
                <p className="text-sm text-gray-600">
                  模型库已同步（共 {modelProgress.total ?? 0} 个），5 秒后自动进入下一步…
                </p>
              )}
              {modelProgress.status === 'failed' && (
                <p className="text-sm text-red-600">模型导入失败，请刷新页面重试。</p>
              )}
              {modelProgress.status === 'idle' && (
                <p className="text-xs text-gray-500">正在准备模型同步…</p>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-medium text-gray-800">渠道初始化</h2>
                <p className="text-xs text-gray-500 mt-1">
                  已预置 DeepSeek 官方渠道，可按需修改名称、协议端点与默认模型。
                </p>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">渠道名称</label>
                <input
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">协议 Endpoints</label>
                <ProtocolEndpointsEditor value={channelEndpoints} onChange={setChannelEndpoints} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  API Key <span className="text-red-500">*</span>
                </label>
                <input
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  type="password"
                  placeholder="sk-..."
                  value={channelApiKey}
                  onChange={(e) => setChannelApiKey(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">默认模型</label>
                <DefaultModelPicker value={defaultModel} onChange={setDefaultModel} />
                <p className="mt-1 text-xs text-gray-400">
                  该默认模型将统一用于后续团队 bot 初始化；可从全量模型库搜索选择（如 qwen、deepseek 等）。
                </p>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-medium text-gray-800">选择团队模版</h2>
                <p className="text-xs text-gray-500 mt-1">选择团队后，系统将按该模版批量创建 bot。</p>
              </div>
              {running && (
                <p className="text-sm text-blue-600">正在初始化团队模版（内置工具 / 角色 / Bot / Skill）…</p>
              )}
              <div className="flex gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="team" checked={team === 'software-team'} onChange={() => setTeam('software-team')} />
                  软研团队
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="team" checked={team === 'marketing-team'} onChange={() => setTeam('marketing-team')} />
                  市场团队
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {teamBots.map((bot) => (
                  <div key={bot.roleCode} className="rounded-lg border border-gray-200 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-gray-800">{bot.name}</p>
                      {bot.tier && (
                        <span className="shrink-0 rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-700">
                          {TIER_LABELS[bot.tier] || bot.tier}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-gray-500">角色：{bot.roleName}</p>
                    <p className="mt-1 text-xs text-gray-400">职能：{bot.roleDescription}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-medium text-gray-800">Onboarding 数据</h2>
                <p className="text-xs text-gray-500 mt-1">
                  初始化 Onboarding 示例项目与打卡任务，用于体验「云端 → Rock 客户端任务下发」。
                </p>
              </div>
              {running && (
                <p className="text-sm text-blue-600">正在创建 Onboarding 项目与打卡任务…</p>
              )}
              <ul className="space-y-2 text-sm text-gray-700">
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 text-blue-600">•</span>
                  <span>创建 Onboarding 项目（帮助团队体验云端到 Rock 客户端的任务下发）</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 text-blue-600">•</span>
                  <span>创建「Onboarding 打卡」任务（调用打卡工具在系统完成打卡）</span>
                </li>
              </ul>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-40"
            disabled={running || (step === 1 ? modelProgress.status !== 'done' : stepDone(current.key))}
            onClick={handleNext}
          >
            {running ? '处理中…' : step === STEPS.length - 1 ? '完成初始化' : '下一步'}
          </button>
        </div>
      </div>
    </div>
  );
}
