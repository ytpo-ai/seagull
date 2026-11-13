import { ConnectorEventService } from './connector-event.service';

describe('ConnectorEventService', () => {
  function buildService(overrides: {
    sessionService?: any;
    eventModel?: any;
    actionLogModel?: any;
    messageModel?: any;
  } = {}) {
    const sessionService = overrides.sessionService || {
      assertOwnedSession: async () => ({ sessionId: 's1', agentId: 'agent-1', scenario: 'plan' }),
    };
    const eventModel = overrides.eventModel || {
      create: async (doc: any) => doc,
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const actionLogModel = overrides.actionLogModel || {
      create: async (doc: any) => doc,
    };
    const messageModel = overrides.messageModel || {
      create: async (doc: any) => doc,
    };
    return new ConnectorEventService(sessionService, eventModel, actionLogModel, messageModel);
  }

  it('tool.call 事件落 action-log 并标记 routed', async () => {
    const createdLogs: any[] = [];
    const service = buildService({
      actionLogModel: { create: async (doc: any) => { createdLogs.push(doc); return doc; } },
    });
    const result = await service.ingest('agent-1', 's1', [
      { eventId: 'e-1', type: 'tool.call', timestamp: new Date().toISOString(), payload: { toolId: 'web-search' } },
    ]);
    expect(result.accepted).toBe(1);
    expect(result.duplicates).toBe(0);
    expect(createdLogs).toHaveLength(1);
    expect(createdLogs[0].action).toBe('tool.call');
    expect(createdLogs[0].contextType).toBe('orchestration');
    expect(createdLogs[0].sourceEventId).toBe('e-1');
  });

  it('eventId 幂等：重复上报去重（S2）', async () => {
    let createCalls = 0;
    const service = buildService({
      eventModel: {
        create: async () => {
          createCalls += 1;
          throw Object.assign(new Error('dup'), { code: 11000 });
        },
        find: () => ({ lean: () => ({ exec: async () => [] }) }),
        updateOne: () => ({ exec: async () => undefined }),
      },
    });
    const result = await service.ingest('agent-1', 's1', [
      { eventId: 'e-1', type: 'tool.call', timestamp: new Date().toISOString() },
    ]);
    expect(result.duplicates).toBe(1);
    expect(result.accepted).toBe(0);
    expect(createCalls).toBe(1);
  });

  it('llm.usage 事件落 agent_messages（usage 聚合）', async () => {
    const createdMessages: any[] = [];
    const service = buildService({
      messageModel: { create: async (doc: any) => { createdMessages.push(doc); return doc; } },
    });
    await service.ingest('agent-1', 's1', [
      {
        eventId: 'e-2',
        type: 'llm.usage',
        timestamp: new Date().toISOString(),
        payload: { model: 'deepseek-v4', tokens: { input: 100, output: 50 }, cost: 0.0012 },
      },
    ]);
    expect(createdMessages).toHaveLength(1);
    expect(createdMessages[0].id).toBe('e-2');
    expect(createdMessages[0].tokens.input).toBe(100);
    expect(createdMessages[0].cost).toBe(0.0012);
  });

  it('来源校验：session 归属不匹配抛 Forbidden（B4）', async () => {
    const service = buildService({
      sessionService: {
        assertOwnedSession: async () => {
          const err = new Error('Session does not belong to agent: agent-1');
          throw err;
        },
      },
    });
    await expect(
      service.ingest('agent-1', 's1', [{ eventId: 'e-1', type: 'tool.call', timestamp: new Date().toISOString() }]),
    ).rejects.toThrow(/does not belong/);
  });

  it('无效事件（缺 eventId/type）被拒绝', async () => {
    const service = buildService();
    const result = await service.ingest('agent-1', 's1', [
      { eventId: '', type: '', timestamp: new Date().toISOString() } as any,
    ]);
    expect(result.rejected).toBe(1);
  });
});
