import { LlmLogService } from './llm-log.service';

describe('LlmLogService', () => {
  function buildService(overrides: Record<string, any> = {}) {
    const model = {
      create: async (doc: any) => doc,
      countDocuments: () => ({ exec: async () => 0 }),
      find: () => ({
        sort: () => ({
          skip: () => ({
            limit: () => ({
              lean: () => ({ exec: async () => [] }),
            }),
          }),
        }),
      }),
      ...overrides,
    };
    return new LlmLogService(model as any);
  }

  it('record 写入一条转发日志', async () => {
    let created: any;
    const service = buildService({
      create: async (doc: any) => {
        created = doc;
        return doc;
      },
    });

    await service.record({
      relayed: true,
      success: true,
      agentBotId: 'bot-a',
      requestModel: 'seagull-relay',
      boundModel: 'deepseek-v4',
      status: 200,
      durationMs: 42,
    });

    expect(created.relayed).toBe(true);
    expect(created.success).toBe(true);
    expect(created.agentBotId).toBe('bot-a');
    expect(created.requestModel).toBe('seagull-relay');
    expect(created.boundModel).toBe('deepseek-v4');
    expect(created.durationMs).toBe(42);
  });

  it('record 落库失败不抛错（best-effort）', async () => {
    const service = buildService({
      create: async () => {
        throw new Error('db down');
      },
    });

    await expect(
      service.record({ relayed: false, success: false, error: 'x' }),
    ).resolves.toBeUndefined();
  });

  it('query 返回分页结果并透传筛选', async () => {
    const logs = [{ id: '1', success: true, timestamp: new Date() }];
    let capturedFilter: any;
    const service = buildService({
      countDocuments: (filter: any) => {
        capturedFilter = filter;
        return { exec: async () => 1 };
      },
      find: () => ({
        sort: () => ({
          skip: () => ({
            limit: () => ({
              lean: () => ({ exec: async () => logs }),
            }),
          }),
        }),
      }),
    });

    const res = await service.query({ page: '1', pageSize: '20', relayed: 'true', agentBotId: 'bot-a' });

    expect(res.total).toBe(1);
    expect(res.logs).toHaveLength(1);
    expect(capturedFilter.relayed).toBe(true);
    expect(capturedFilter.agentBotId).toBe('bot-a');
  });
});
