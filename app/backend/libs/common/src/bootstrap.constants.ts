/**
 * 系统启动初始化（bootstrap）共享常量与类型。
 * 供 gateway（状态检测/命令下发 API）与独立 bootstrap worker 共用，避免字符串漂移。
 */

export const BOOTSTRAP_COMMAND_QUEUE_KEY = 'queue:bootstrap:commands';
export const BOOTSTRAP_PROGRESS_CHANNEL = 'channel:bootstrap:progress';
export const BOOTSTRAP_DEAD_LETTER_KEY = 'queue:bootstrap:dead-letter';

export const BOOTSTRAP_COMMAND_TYPES = [
  'admin.init',
  'models.init',
  'channels.init',
  'roles-tools-bots.init',
  'onboarding-data.init',
] as const;
export type BootstrapCommandType = (typeof BOOTSTRAP_COMMAND_TYPES)[number];

export const BOOTSTRAP_STATUSES = ['uninitialized', 'initializing', 'migrating', 'ready'] as const;
export type BootstrapStatus = (typeof BOOTSTRAP_STATUSES)[number];

export const BOOTSTRAP_STEPS = ['admin', 'models', 'channels', 'roles-tools-bots', 'onboarding-data'] as const;
export type BootstrapStep = (typeof BOOTSTRAP_STEPS)[number];

/** API 下发到 Redis 队列的初始化命令。 */
export type BootstrapCommand = {
  requestId: string;
  commandType: BootstrapCommandType;
  payload?: Record<string, unknown>;
  attempt?: number;
  maxAttempts?: number;
};

/** worker 执行后 publish 到 progress channel 的事件。 */
export type BootstrapProgressEvent = {
  requestId: string;
  commandType: BootstrapCommandType;
  status: 'running' | 'completed' | 'failed' | 'skipped';
  message?: string;
  finishedAt?: string;
};

/**
 * 三态判定（纯函数，gateway 与 worker 共用）：
 * - 无 seedManifestVersion 记录 → uninitialized（初始化未完成，含首次启动与中途续跑）
 * - seedManifestVersion 落后于当前 manifest → migrating（需迁移）
 * - 否则 ready
 *
 * 说明：seedManifestVersion 由最后一个步骤（roles-tools-bots.init）写入，
 * 因此「未写 version」即视为初始化尚未完成，即使管理员已创建。
 */
export function resolveBootstrapStatus(input: {
  seedManifestVersion?: number;
  currentManifestVersion: number;
}): BootstrapStatus {
  const hasRecord = input.seedManifestVersion !== undefined && input.seedManifestVersion !== null;
  if (!hasRecord) {
    return 'uninitialized';
  }
  const installed = Number(input.seedManifestVersion || 0);
  if (installed > 0 && installed < input.currentManifestVersion) {
    return 'migrating';
  }
  return 'ready';
}

/**
 * seed 升级建议级别（依据「不升级对系统功能的影响」）：
 * - required           必须（不升级会破坏核心功能）
 * - strong-recommended 强烈建议（不升级影响重要功能）
 * - recommended        建议（不升级缺少改进/优化）
 * - optional           可以升级（不升级无功能影响）
 */
export const SEED_UPGRADE_SEVERITIES = ['required', 'strong-recommended', 'recommended', 'optional'] as const;
export type SeedUpgradeSeverity = (typeof SEED_UPGRADE_SEVERITIES)[number];

export type SeedChangelogEntry = {
  version: number;
  title: string;
  severity: SeedUpgradeSeverity;
  impact: string;
  changes: string[];
};

export type SeedUpgradeInfo = {
  installedVersion: number;
  currentVersion: number;
  recommendation: SeedUpgradeSeverity;
  pending: SeedChangelogEntry[];
};

const SEED_UPGRADE_SEVERITY_RANK: Record<SeedUpgradeSeverity, number> = {
  optional: 0,
  recommended: 1,
  'strong-recommended': 2,
  required: 3,
};

/**
 * 计算待升级的 seed 变更与整体建议级别（纯函数）。
 * - 无已安装版本记录（installed<=0）或已追平（installed>=current）→ null。
 * - pending = changelog 中 installed < version <= current 的条目，按 version 升序。
 * - recommendation = pending 中最高 severity。
 * - 无 pending 条目（老 manifest 无 changelog）→ null。
 */
export function resolveSeedUpgrade(input: {
  seedManifestVersion?: number;
  currentManifestVersion: number;
  changelog: SeedChangelogEntry[];
}): SeedUpgradeInfo | null {
  const installed = Number(input.seedManifestVersion || 0);
  const current = Number(input.currentManifestVersion || 0);
  if (installed <= 0 || installed >= current) return null;

  const pending = (input.changelog || [])
    .filter((entry) => Number(entry.version) > installed && Number(entry.version) <= current)
    .sort((a, b) => Number(a.version) - Number(b.version));
  if (pending.length === 0) return null;

  const recommendation = pending.reduce<SeedUpgradeSeverity>(
    (max, entry) =>
      SEED_UPGRADE_SEVERITY_RANK[entry.severity] > SEED_UPGRADE_SEVERITY_RANK[max] ? entry.severity : max,
    pending[0].severity,
  );

  return { installedVersion: installed, currentVersion: current, recommendation, pending };
}
