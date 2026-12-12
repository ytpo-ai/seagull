import { ConnectorEventService } from './connector-event.service';

describe('ConnectorEventService', () => {
  function buildService(overrides: {
    sessionService?: any;
    workQueueService?: any;
    eventModel?: any;
    actionLogModel?: any;
    messageModel?: any;
  } = {}) {
    const sessionService = overrides.sessionService || {
      assertOwnedSession: async () => ({ sessionId: 's1', agentId: 'agent-1', scenario: 'plan' }),
      completeSession: async () => undefined,
    };
    const workQueueService = overrides.workQueueService || {
      markBotCompleted: async () => ({}),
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
    return new ConnectorEventService(sessionService, workQueueService, eventModel, actionLogModel, messageModel);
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

  it('llm.usage 事件保留 content/reasoning/toolCalls 并回填空 content', async () => {
    const createdMessages: any[] = [];
    const service = buildService({
      messageModel: { create: async (doc: any) => { createdMessages.push(doc); return doc; } },
    });
    await service.ingest('agent-1', 's1', [
      {
        eventId: 'e-3',
        type: 'llm.usage',
        timestamp: new Date().toISOString(),
        payload: {
          model: 'deepseek-v4',
          tokens: { input: 100, output: 50 },
          reasoning: 'let me think',
          toolCalls: [{ name: 'bash', arguments: '{"cmd":"ls"}' }],
        },
      },
    ]);
    expect(createdMessages[0].content).toContain('[思考]');
    expect(createdMessages[0].content).toContain('let me think');
    expect(createdMessages[0].content).toContain('[工具调用]');
    expect(createdMessages[0].content).toContain('bash');
    expect(createdMessages[0].metadata.reasoning).toBe('let me think');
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

  it('run.complete（task-execution + taskId）自动 markBotCompleted', async () => {
    const calls: Array<{ id: string; by: string }> = [];
    let completed = false;
    const service = buildService({
      sessionService: {
        assertOwnedSession: async () => ({ sessionId: 's1', agentId: 'agent-1', scenario: 'task-execution', taskId: 'task-1' }),
        completeSession: async () => { completed = true; },
      },
      workQueueService: {
        markBotCompleted: async (id: string, by: string) => { calls.push({ id, by }); },
      },
    });
    const result = await service.ingest('agent-1', 's1', [
      { eventId: 'e-run', type: 'run.complete', timestamp: new Date().toISOString(), payload: {} },
    ]);
    expect(result.accepted).toBe(1);
    expect(completed).toBe(true);
    expect(calls).toEqual([{ id: 'task-1', by: 'agent-1' }]);
  });

  it('run.complete（非 task-execution 或无 taskId）不 markBotCompleted', async () => {
    const calls: string[] = [];
    const service = buildService({
      sessionService: {
        assertOwnedSession: async () => ({ sessionId: 's1', agentId: 'agent-1', scenario: 'plan' }),
        completeSession: async () => undefined,
      },
      workQueueService: {
        markBotCompleted: async (id: string) => { calls.push(id); },
      },
    });
    await service.ingest('agent-1', 's1', [
      { eventId: 'e-run', type: 'run.complete', timestamp: new Date().toISOString(), payload: {} },
    ]);
    expect(calls).toEqual([]);
  });
});
