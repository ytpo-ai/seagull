import { ConnectorHarnessRegistry } from './connector-harness.registry';
import { ConnectorDaemon } from '../daemon/connector-daemon.service';
import { ConnectorHarness } from '../contracts/harness.types';

function harness(connectorType: string, overrides: Partial<ConnectorHarness> = {}): ConnectorHarness {
  return {
    connectorType,
    transport: 'http-own',
    createSession: async () => ({ sessionId: 's', agentId: 'a', connectorType, scenario: 'task', contextLayers: [] }),
    getContext: async () => ({ agentId: 'a', roleCode: '', tier: 'executor', identity: '', memory: '', contextLayers: [], model: { providerId: '', modelId: '' }, skills: [] }),
    completeSession: async () => undefined,
    ...overrides,
  };
}

describe('ConnectorHarnessRegistry', () => {
  it('register/get 按 connectorType 解析，重复注册抛错', () => {
    const registry = new ConnectorHarnessRegistry();
    registry.register(harness('codex'));
    expect(registry.get('codex').connectorType).toBe('codex');
    expect(registry.has('codex')).toBe(true);
    expect(() => registry.register(harness('codex'))).toThrow(/Duplicate harness/);
    expect(() => registry.get('unknown')).toThrow(/Unknown harness/);
  });
});

describe('ConnectorDaemon', () => {
  function buildDaemon(workQueueOverrides: { sweepStalled?: () => Promise<number> } = {}) {
    const registry = new ConnectorHarnessRegistry();
    const workQueue: any = {
      sweepStalled: workQueueOverrides.sweepStalled || (async () => 0),
    };
    return { registry, daemon: new ConnectorDaemon(registry, workQueue) };
  }

  it('registerHarness + trackSession + wake 委派给 harness', async () => {
    const { daemon } = buildDaemon();
    let wokeWith: unknown;
    daemon.registerHarness(
      harness('codex', {
        wake: async (_sessionId, task) => {
          wokeWith = task;
        },
      }),
    );
    daemon.trackSession('s1', 'codex');
    await daemon.wake('s1', { taskId: 't1', type: 'task', title: 'x', description: '', status: 'pending' });
    expect(wokeWith).toMatchObject({ taskId: 't1' });
  });

  it('probe 缺 probe 实现时回退 idle', async () => {
    const { registry, daemon } = buildDaemon();
    registry.register(harness('codex'));
    daemon.trackSession('s1', 'codex');
    await expect(daemon.probe('s1')).resolves.toBe('idle');
  });

  it('wake：session 未被 daemon 跟踪 → 抛错', async () => {
    const { daemon } = buildDaemon();
    await expect(
      daemon.wake('unknown', { taskId: 't1', type: 'task', title: 'x', description: '', status: 'pending' }),
    ).rejects.toThrow(/Session not tracked/);
  });

  it('sweepStalled 委托 WorkQueueService.sweepStalled', async () => {
    const { daemon } = buildDaemon({ sweepStalled: async () => 3 });
    await expect(daemon.sweepStalled()).resolves.toBe(3);
  });
});
