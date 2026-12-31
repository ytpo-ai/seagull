import { AgentExecutorEngineRouter } from './agent-executor-engine.router';

describe('AgentExecutorEngineRouter', () => {
  const nativeDetailed = {
    mode: 'detailed',
    channel: 'native',
    execute: jest.fn(),
  } as any;
  const nativeStreaming = {
    mode: 'streaming',
    channel: 'native',
    execute: jest.fn(),
  } as any;

  it('resolves native engine by mode', () => {
    const router = new AgentExecutorEngineRouter(nativeDetailed, nativeStreaming);

    expect(router.resolve('detailed', 'native')).toBe(nativeDetailed);
    expect(router.resolve('streaming', 'native')).toBe(nativeStreaming);
  });

  it('throws when route does not exist', () => {
    const onlyDetailed = {
      mode: 'detailed',
      channel: 'native',
      execute: jest.fn(),
    } as any;
    const router = new AgentExecutorEngineRouter(onlyDetailed, onlyDetailed);

    expect(() => router.resolve('streaming', 'native')).toThrow(
      'Agent executor engine not found for mode=streaming channel=native',
    );
  });
});
