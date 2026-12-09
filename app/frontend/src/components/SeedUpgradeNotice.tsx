import { useEffect, useState } from 'react';
import { ArrowUpCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import {
  bootstrapService,
  SeedUpgradeInfo,
  SeedUpgradeSeverity,
} from '../services/bootstrapService';
import { useToast } from '../hooks/useToast';
import Toast from './Toast';

const SEVERITY_META: Record<SeedUpgradeSeverity, { label: string; badge: string; dot: string }> = {
  required: { label: '必须', badge: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-red-500' },
  'strong-recommended': {
    label: '强烈建议',
    badge: 'bg-orange-50 text-orange-700 border-orange-200',
    dot: 'bg-orange-500',
  },
  recommended: { label: '建议', badge: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500' },
  optional: { label: '可以升级', badge: 'bg-gray-50 text-gray-600 border-gray-200', dot: 'bg-gray-400' },
};

/**
 * seed 升级提示（非阻断）：管理员在导航条看到「有更新」提示，点击查看变更与建议级别，按需迁移。
 * 迁移复用 onboarding-data.init（worker 重灌 seed 并回填版本号），轮询整体 status 直到 ready。
 */
const SeedUpgradeNotice: React.FC<{ isAdmin: boolean }> = ({ isAdmin }) => {
  const [upgrade, setUpgrade] = useState<SeedUpgradeInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast, showToast, clearToast } = useToast();

  useEffect(() => {
    if (!isAdmin) {
      setUpgrade(null);
      return;
    }
    const refresh = async () => {
      try {
        const s = await bootstrapService.getStatus();
        setUpgrade(s.upgrade || null);
      } catch {
        // 拉取失败不打扰用户，保持当前状态
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(timer);
  }, [isAdmin]);

  const startMigration = async () => {
    setMigrating(true);
    setError(null);
    try {
      await bootstrapService.dispatch('onboarding-data.init', undefined);
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const s = await bootstrapService.getStatus();
        if (s.status === 'ready') {
          setUpgrade(null);
          setOpen(false);
          setMigrating(false);
          showToast('success', 'seed 数据迁移完成');
          return;
        }
      }
      throw new Error('迁移超时，请稍后重试');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setMigrating(false);
    }
  };

  if (!isAdmin || !upgrade) return null;

  const rec = SEVERITY_META[upgrade.recommendation];

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setError(null);
        }}
        className="relative inline-flex items-center justify-center h-9 px-2 rounded-md border border-amber-200 text-amber-600 hover:bg-amber-50"
        title="seed 数据有更新"
      >
        <ArrowUpCircleIcon className="h-5 w-5" />
        <span className={`absolute -top-1 -right-1 h-[10px] w-[10px] rounded-full ${rec.dot}`} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-xl shadow-xl border border-gray-200 max-h-[80vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-gray-900">seed 数据有更新</h2>
                <span className={`text-xs px-2 py-0.5 rounded-full border ${rec.badge}`}>{rec.label}</span>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="text-gray-400 hover:text-gray-600"
                aria-label="关闭"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="px-4 py-2 text-xs text-gray-500 border-b border-gray-100">
              当前已安装 v{upgrade.installedVersion}，最新 v{upgrade.currentVersion}；不升级的影响见下方说明。
            </div>

            <div className="px-4 py-3 overflow-y-auto space-y-3">
              {upgrade.pending.map((entry) => {
                const m = SEVERITY_META[entry.severity];
                return (
                  <div key={entry.version} className="rounded-lg border border-gray-200 p-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-800">
                        v{entry.version} {entry.title}
                      </span>
                      <span className={`text-xs px-2 py-0.5 rounded-full border ${m.badge}`}>{m.label}</span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">不升级的影响：{entry.impact}</p>
                    <ul className="mt-2 space-y-1">
                      {entry.changes.map((change, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-xs text-gray-600">
                          <span className="mt-0.5 text-amber-500">•</span>
                          <span>{change}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            {error && <div className="mx-4 my-2 p-2 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

            <div className="px-4 py-3 border-t border-gray-200 flex justify-end gap-2">
              <button
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50"
              >
                稍后
              </button>
              <button
                onClick={startMigration}
                disabled={migrating}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-40"
              >
                {migrating ? '迁移中…' : '立即迁移'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </>
  );
};

export default SeedUpgradeNotice;
