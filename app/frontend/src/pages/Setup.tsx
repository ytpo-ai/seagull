import { useEffect, useState } from 'react';
import { bootstrapService, BootstrapCommandType, BootstrapStatusResponse } from '../services/bootstrapService';

const STEPS: Array<{ key: string; command: BootstrapCommandType; title: string }> = [
  { key: 'admin', command: 'admin.init', title: '管理员账号' },
  { key: 'channels', command: 'channels.init', title: '渠道初始化' },
  { key: 'models', command: 'models.init', title: '模型库本地化' },
  { key: 'roles-tools-bots', command: 'roles-tools-bots.init', title: '团队模版' },
];

function stepIndexFromStatus(status: BootstrapStatusResponse): number {
  const steps = status.steps || {};
  const idx = STEPS.findIndex((s) => !steps[s.key] || steps[s.key].status !== 'done');
  // 首次启动：从 0 开始；迁移：admin/channels 已完成则从 models 开始
  return idx === -1 ? STEPS.length - 1 : Math.max(0, idx);
}

export default function Setup({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<BootstrapStatusResponse | null>(null);
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 表单字段
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [skipChannels, setSkipChannels] = useState(true);
  const [defaultModelId, setDefaultModelId] = useState('');
  const [team, setTeam] = useState<'software-team' | 'marketing-team'>('software-team');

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
  }, []);

  const dispatchAndWait = async (command: BootstrapCommandType, payload: Record<string, unknown> | undefined, stepKey: string) => {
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
      refreshStatus().then((next) => (next.status === 'ready' ? onDone() : undefined));
    }
  };

  const stepDone = (key: string) => {
    const st = status?.steps?.[key]?.status;
    return st === 'done' || st === 'skipped';
  };

  const migrating = status?.status === 'migrating';
  const current = STEPS[step];

  const stepBadge = (key: string, index: number) => {
    const done = stepDone(key);
    const active = index === step;
    return (
      <div key={key} className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${done ? 'text-green-700 bg-green-50' : active ? 'text-blue-700 bg-blue-50 font-medium' : 'text-gray-400'}`}>
        <span className="w-5 h-5 rounded-full border flex items-center justify-center text-xs">
          {done ? '✓' : index + 1}
        </span>
        {STEPS[index].title}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
        <div className="mb-6">
          <h1 className="text-xl font-semibold text-gray-900">系统初始化</h1>
          <p className="text-sm text-gray-500 mt-1">
            {migrating ? '检测到 seed 数据版本变化，请完成迁移以继续使用系统。' : '首次启动，请按步骤完成初始化。'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {STEPS.map((s, i) => stepBadge(s.key, i))}
        </div>

        {error && <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

        <div className="mb-6 min-h-[180px]">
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
              <h2 className="font-medium text-gray-800">渠道初始化（可跳过）</h2>
              <p className="text-xs text-gray-500">
                初始化官方渠道预设。跳过则各 Bot 的模型需后续手动逐个设置。
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={skipChannels} onChange={(e) => setSkipChannels(e.target.checked)} />
                跳过渠道初始化
              </label>
              {!skipChannels && (
                <input className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="默认模型 ID（可选，如 gpt-4o-mini）" value={defaultModelId} onChange={(e) => setDefaultModelId(e.target.value)} />
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <h2 className="font-medium text-gray-800">模型库本地化</h2>
              <p className="text-xs text-gray-500">将本地模型快照导入模型库，供离线使用。</p>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <h2 className="font-medium text-gray-800">选择团队模版</h2>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="team" checked={team === 'software-team'} onChange={() => setTeam('software-team')} />
                软研团队
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="team" checked={team === 'marketing-team'} onChange={() => setTeam('marketing-team')} />
                市场团队
              </label>
            </div>
          )}
        </div>

        <div className="flex justify-between">
          <button
            className="px-4 py-2 rounded-lg text-sm text-gray-500 disabled:opacity-40"
            disabled={step === 0 || running}
            onClick={() => setStep(Math.max(0, step - 1))}
          >
            上一步
          </button>
          <button
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-40"
            disabled={running || stepDone(current.key)}
            onClick={async () => {
              try {
                if (step === 0) {
                  await dispatchAndWait('admin.init', { email, name, password }, 'admin');
                } else if (step === 1) {
                  await dispatchAndWait('channels.init', skipChannels ? { skip: true } : { skip: false, defaultModelId: defaultModelId.trim() || undefined }, 'channels');
                } else if (step === 2) {
                  await dispatchAndWait('models.init', undefined, 'models');
                } else if (step === 3) {
                  await dispatchAndWait('roles-tools-bots.init', { team }, 'roles-tools-bots');
                }
                next();
              } catch {
                // 错误已在 dispatchAndWait 中记录
              }
            }}
          >
            {running ? '处理中…' : step === STEPS.length - 1 ? '完成初始化' : '下一步'}
          </button>
        </div>
      </div>
    </div>
  );
}
