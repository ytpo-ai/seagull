/**
 * 系统启动初始化（bootstrap）共享常量与类型。
 * 供 gateway（状态检测/命令下发 API）与独立 bootstrap worker 共用，避免字符串漂移。
 */

export const BOOTSTRAP_COMMAND_QUEUE_KEY = 'queue:bootstrap:commands';
export const BOOTSTRAP_PROGRESS_CHANNEL = 'channel:bootstrap:progress';
export const BOOTSTRAP_DEAD_LETTER_KEY = 'queue:bootstrap:dead-letter';

export const BOOTSTRAP_COMMAND_TYPES = [
  'admin.init',
  'channels.init',
  'models.init',
  'roles-tools-bots.init',
] as const;
export type BootstrapCommandType = (typeof BOOTSTRAP_COMMAND_TYPES)[number];

export const BOOTSTRAP_STATUSES = ['uninitialized', 'initializing', 'migrating', 'ready'] as const;
export type BootstrapStatus = (typeof BOOTSTRAP_STATUSES)[number];

export const BOOTSTRAP_STEPS = ['admin', 'channels', 'models', 'roles-tools-bots'] as const;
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
 * - 无 admin 且无 bootstrap 记录 → uninitialized（首次启动）
 * - 有记录但 seedManifestVersion 落后于当前 manifest → migrating（需迁移）
 * - 否则 ready
 */
export function resolveBootstrapStatus(input: {
  hasAdmin: boolean;
  seedManifestVersion?: number;
  currentManifestVersion: number;
}): BootstrapStatus {
  const hasRecord = input.seedManifestVersion !== undefined && input.seedManifestVersion !== null;
  if (!input.hasAdmin && !hasRecord) {
    return 'uninitialized';
  }
  const installed = Number(input.seedManifestVersion || 0);
  if (installed > 0 && installed < input.currentManifestVersion) {
    return 'migrating';
  }
  return 'ready';
}
