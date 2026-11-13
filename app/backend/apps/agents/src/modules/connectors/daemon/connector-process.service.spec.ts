import { ConnectorProcessService } from './connector-process.service';
import {
  buildLaunchCommand,
  buildLaunchEnv,
  mapExitCode,
} from '../contracts/process.types';

describe('process.types 纯函数', () => {
  it('buildLaunchEnv 注入三件套', () => {
    const env = buildLaunchEnv({ baseUrl: 'http://x', sessionId: 's1', agentApiKey: 'k1' });
    expect(env).toEqual({
      SEAGULL_BASE_URL: 'http://x',
      SEAGULL_SESSION_ID: 's1',
      SEAGULL_AGENT_API_KEY: 'k1',
    });
  });

  it('mapExitCode：0=success，非0/null=failed', () => {
    expect(mapExitCode(0)).toBe('success');
    expect(mapExitCode(1)).toBe('failed');
    expect(mapExitCode(null)).toBe('failed');
    expect(mapExitCode(undefined)).toBe('failed');
  });

  it('buildLaunchCommand 替换 {prompt} 占位符', () => {
    const cmd = buildLaunchCommand(['codex', 'exec', '{prompt}'], { id: 't1', title: '实现登录', description: '写代码' });
    expect(cmd).toEqual(['codex', 'exec', '实现登录\n写代码']);
  });
});

describe('ConnectorProcessService', () => {
  function buildService(opts: { spawnFn?: any; sessionService?: any } = {}) {
    const sessionService = opts.sessionService || {
      createSession: async () => ({ sessionId: 's1', agentId: 'a1', connectorType: 'codex', scenario: 'task', contextLayers: [] }),
      completeSession: async () => undefined,
    };
    const service = new ConnectorProcessService(sessionService, opts.spawnFn);
    return { service, sessionService };
  }

  it('launch：spawn 注入三件套环境变量并返回 handle', async () => {
    let captured: any;
    const fakeSpawn: any = (_cmd: string, args: string[], options: any) => {
      captured = { cmd: _cmd, args, options };
      const child: any = { pid: 123, on: () => {} };
      return child;
    };
    const { service } = buildService({ spawnFn: fakeSpawn });
    const handle = await service.launch(
      { harness: 'codex', agentId: 'a1', scenario: 'task', task: { id: 't1', title: 'x', description: 'y' } },
      { connectorType: 'codex', transport: 'http-own', launch: { command: ['codex', 'exec', '{prompt}'], env: [] } },
      { baseUrl: 'http://gw:3100', agentApiKey: 'key-1' },
    );
    expect(handle.sessionId).toBe('s1');
    expect(handle.pid).toBe(123);
    expect(captured.cmd).toBe('codex');
    expect(captured.options.env.SEAGULL_SESSION_ID).toBe('s1');
    expect(captured.options.env.SEAGULL_BASE_URL).toBe('http://gw:3100');
    expect(captured.options.env.SEAGULL_AGENT_API_KEY).toBe('key-1');
  });

  it('finalize：兜底结束调用 completeSession', async () => {
    let completed = false;
    const { service } = buildService({
      sessionService: {
        createSession: async () => ({ sessionId: 's1' }),
        completeSession: async () => {
          completed = true;
        },
      },
    });
    await service.finalize('a1', { launchId: 'l1', sessionId: 's1', status: 'running', startedAt: '' }, 'failed');
    expect(completed).toBe(true);
  });
});
