import { AgentTaskWorker } from './agent-task.worker';

/**
 * 超时机制单元测试
 *
 * 覆盖场景：
 * 1. withStepTimeout — promise 超时触发 STEP_TIMEOUT_EXCEEDED
 * 2. withStepTimeout — promise 正常完成不触发超时
 * 3. withAbsoluteDeadline — taskTimeoutMs < stepTimeoutMs 时优先触发 TASK_TIMEOUT_EXCEEDED
 * 4. isRetryableError — STEP_TIMEOUT_EXCEEDED 不可重试（P1-3 修复验证）
 * 5. isRetryableError — TASK_TIMEOUT_EXCEEDED 不可重试
 * 6. isRetryableError — 普通 timeout/network 错误仍可重试
 */

function createWorkerInstance(): AgentTaskWorker {
  // 创建最小 mock 实例，仅用于调用 private 方法
  const worker = Object.create(AgentTaskWorker.prototype) as any;
  worker.logger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
  return worker;
}

// ============================================================
// 1. withStepTimeout 测试
// ============================================================
describe('withStepTimeout', () => {
  it('rejects with STEP_TIMEOUT_EXCEEDED when promise exceeds timeout', async () => {
    const worker = createWorkerInstance() as any;
    const onTimeout = jest.fn().mockResolvedValue(undefined);
    const neverResolve = new Promise<string>(() => {});

    await expect(
      worker.withStepTimeout(neverResolve, 50, onTimeout),
    ).rejects.toThrow('STEP_TIMEOUT_EXCEEDED');

    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('resolves normally when promise completes before timeout', async () => {
    const worker = createWorkerInstance() as any;
    const onTimeout = jest.fn().mockResolvedValue(undefined);
    const fastPromise = Promise.resolve('done');

    const result = await worker.withStepTimeout(fastPromise, 5000, onTimeout);
    expect(result).toBe('done');
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('clears timer on promise rejection', async () => {
    const worker = createWorkerInstance() as any;
    const onTimeout = jest.fn().mockResolvedValue(undefined);
    const failingPromise = Promise.reject(new Error('custom_error'));

    await expect(
      worker.withStepTimeout(failingPromise, 5000, onTimeout),
    ).rejects.toThrow('custom_error');
    expect(onTimeout).not.toHaveBeenCalled();
  });
});

// ============================================================
// 3. withAbsoluteDeadline 测试（任务级 watchdog）
// ============================================================
describe('withAbsoluteDeadline', () => {
  it('rejects with TASK_TIMEOUT_EXCEEDED when deadline is reached', async () => {
    const worker = createWorkerInstance() as any;
    const onTimeout = jest.fn().mockResolvedValue(undefined);
    const neverResolve = new Promise<string>(() => {});
    const deadlineAt = Date.now() + 50;

    await expect(
      worker.withAbsoluteDeadline(neverResolve, deadlineAt, onTimeout),
    ).rejects.toThrow('TASK_TIMEOUT_EXCEEDED');

    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('rejects immediately when deadline has already passed', async () => {
    const worker = createWorkerInstance() as any;
    const onTimeout = jest.fn().mockResolvedValue(undefined);
    const neverResolve = new Promise<string>(() => {});
    const pastDeadline = Date.now() - 1000;

    await expect(
      worker.withAbsoluteDeadline(neverResolve, pastDeadline, onTimeout),
    ).rejects.toThrow('TASK_TIMEOUT_EXCEEDED');

    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('resolves normally when promise completes before deadline', async () => {
    const worker = createWorkerInstance() as any;
    const onTimeout = jest.fn().mockResolvedValue(undefined);
    const fastPromise = Promise.resolve('result');
    const deadlineAt = Date.now() + 5000;

    const result = await worker.withAbsoluteDeadline(fastPromise, deadlineAt, onTimeout);
    expect(result).toBe('result');
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('TASK_TIMEOUT fires before STEP_TIMEOUT when task deadline is shorter', async () => {
    const worker = createWorkerInstance() as any;
    const stepOnTimeout = jest.fn().mockResolvedValue(undefined);
    const taskOnTimeout = jest.fn().mockResolvedValue(undefined);
    const neverResolve = new Promise<string>(() => {});

    // step timeout = 5 秒，task deadline = 50ms
    const stepPromise = worker.withStepTimeout(neverResolve, 5000, stepOnTimeout);
    const taskDeadlineAt = Date.now() + 50;

    await expect(
      worker.withAbsoluteDeadline(stepPromise, taskDeadlineAt, taskOnTimeout),
    ).rejects.toThrow('TASK_TIMEOUT_EXCEEDED');

    expect(taskOnTimeout).toHaveBeenCalledTimes(1);
    // step timeout 不应被触发（因为 task watchdog 先触发）
    expect(stepOnTimeout).not.toHaveBeenCalled();
  });
});

// ============================================================
// 4. isRetryableError 测试
// ============================================================
describe('isRetryableError', () => {
  const worker = createWorkerInstance() as any;

  it('returns false for STEP_TIMEOUT_EXCEEDED (P1-3 fix)', () => {
    expect(worker.isRetryableError('STEP_TIMEOUT_EXCEEDED')).toBe(false);
  });

  it('returns false for TASK_TIMEOUT_EXCEEDED', () => {
    expect(worker.isRetryableError('TASK_TIMEOUT_EXCEEDED')).toBe(false);
  });

  it('returns false for cancel errors', () => {
    expect(worker.isRetryableError('user_cancel')).toBe(false);
    expect(worker.isRetryableError('cancelled')).toBe(false);
  });

  it('returns false for auth/permission errors', () => {
    expect(worker.isRetryableError('authentication_failed')).toBe(false);
    expect(worker.isRetryableError('permission_denied')).toBe(false);
  });

  it('returns true for generic timeout (e.g., HTTP ETIMEDOUT)', () => {
    expect(worker.isRetryableError('ETIMEDOUT')).toBe(true);
    expect(worker.isRetryableError('connect timeout')).toBe(true);
  });

  it('returns true for network errors', () => {
    expect(worker.isRetryableError('ECONNRESET')).toBe(true);
    expect(worker.isRetryableError('network error')).toBe(true);
  });

  it('returns true for 429 / 5xx', () => {
    expect(worker.isRetryableError('429 Too Many Requests')).toBe(true);
    expect(worker.isRetryableError('5xx server error')).toBe(true);
  });

  it('returns false for empty/unknown', () => {
    expect(worker.isRetryableError('')).toBe(false);
    expect(worker.isRetryableError('some random error')).toBe(false);
  });
});
