import { ConnectorEventService } from './connector-event.service';

describe('ConnectorEventService', () => {
  function buildService(overrides: {
    sessionService?: any;
    workQueueService?: any;
    eventModel?: any;
    actionLogModel?: any;
    messageModel?: any;
    partModel?: any;
    sessionModel?: any;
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
    const partModel = overrides.partModel || {
      create: async (doc: any) => doc,
    };
    const sessionModel = overrides.sessionModel || {
      findOneAndUpdate: () => ({ exec: async () => undefined }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    return new ConnectorEventService(
      sessionService,
      workQueueService,
      eventModel,
      actionLogModel,
      messageModel,
      partModel,
      sessionModel,
    );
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

  it('llm.usage 事件落 agent_messages（usage 聚合，兼容旧事件）', async () => {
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
          throw new Error('Session does not belong to agent: agent-1');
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

  it('一条完整 DSH 事件流回放 → messages/parts 与事件一一对应', async () => {
    const createdMessages: any[] = [];
    const createdParts: any[] = [];
    const service = buildService({
      messageModel: { create: async (doc: any) => { createdMessages.push(doc); return doc; } },
      partModel: { create: async (doc: any) => { createdParts.push(doc); return doc; } },
    });

    const events = [
      { eventId: 's1:1', type: 'turn.start', timestamp: 't1', payload: { turn: 1 } },
      { eventId: 's1:2', type: 'system.message', timestamp: 't2', payload: { turn: 1, step: 1, text: 'system prompt' } },
      { eventId: 's1:3', type: 'user.message', timestamp: 't3', payload: { text: 'build a todo app', source: 'user' } },
      { eventId: 's1:4', type: 'step.start', timestamp: 't4', payload: { turn: 1, step: 1 } },
      {
        eventId: 's1:5',
        type: 'assistant.message',
        timestamp: 't5',
        payload: {
          turn: 1,
          step: 1,
          text: 'ok',
          reasoning: 'thinking',
          toolCalls: [{ id: 'call-1', name: 'bash', arguments: '{"cmd":"ls"}' }],
          tokens: { input: 100, output: 50, total: 150 },
        },
      },
      { eventId: 's1:6', type: 'tool.call', timestamp: 't6', payload: { turn: 1, step: 1, callId: 'call-1', name: 'bash', arguments: '{"cmd":"ls"}' } },
      { eventId: 's1:7', type: 'tool.result', timestamp: 't7', payload: { turn: 1, step: 1, toolCallId: 'call-1', content: 'file list', isError: false } },
      { eventId: 's1:8', type: 'step.complete', timestamp: 't8', payload: { turn: 1, step: 1 } },
      { eventId: 's1:9', type: 'turn.complete', timestamp: 't9', payload: { turn: 1, outcome: 'success' } },
    ];

    const result = await service.ingest('agent-1', 's1', events);
    expect(result.accepted).toBe(9);

    const byRole = (role: string) => createdMessages.filter((m) => m.role === role);
    const byType = (type: string) => createdParts.filter((p) => p.type === type);

    // 消息：system / user / assistant 各一条
    expect(byRole('system')).toHaveLength(1);
    expect(byRole('system')[0].content).toBe('system prompt');
    expect(byRole('system')[0].turn).toBe(1);

    expect(byRole('user')).toHaveLength(1);
    expect(byRole('user')[0].content).toBe('build a todo app');
    expect(byRole('user')[0].turn).toBe(1);

    const assistant = byRole('assistant');
    expect(assistant).toHaveLength(1);
    expect(assistant[0].content).toBe('ok');
    expect(assistant[0].turn).toBe(1);
    expect(assistant[0].stepIndex).toBe(1);
    expect(assistant[0].metadata.reasoning).toBe('thinking');
    expect(assistant[0].tokens.total).toBe(150);

    // parts：reasoning / tool_call / tool_result / step_start / step_finish 全齐
    expect(byType('reasoning')).toHaveLength(1);
    expect(byType('reasoning')[0].messageId).toBe(assistant[0].id);

    expect(byType('step_start')).toHaveLength(1);
    expect(byType('step_start')[0].messageId).toBe(assistant[0].id);

    const toolCalls = byType('tool_call');
    expect(toolCalls).toHaveLength(1);
    expect(toolCalls[0].toolId).toBe('bash');
    expect(toolCalls[0].toolCallId).toBe('call-1');
    expect(toolCalls[0].input).toEqual({ cmd: 'ls' });

    const toolResults = byType('tool_result');
    expect(toolResults).toHaveLength(1);
    expect(toolResults[0].toolCallId).toBe('call-1');
    expect(toolResults[0].output).toBe('file list');

    expect(byType('step_finish')).toHaveLength(1);
  });

  it('assistant.message 空正文回退展示 reasoning/toolCalls', async () => {
    const createdMessages: any[] = [];
    const service = buildService({
      messageModel: { create: async (doc: any) => { createdMessages.push(doc); return doc; } },
    });
    await service.ingest('agent-1', 's1', [
      {
        eventId: 'e-3',
        type: 'assistant.message',
        timestamp: new Date().toISOString(),
        payload: {
          turn: 1,
          step: 1,
          reasoning: 'let me think',
          toolCalls: [{ name: 'bash', arguments: '{"cmd":"ls"}' }],
        },
      },
    ]);
    expect(createdMessages).toHaveLength(1);
    expect(createdMessages[0].content).toContain('[思考]');
    expect(createdMessages[0].content).toContain('let me think');
    expect(createdMessages[0].content).toContain('[工具调用]');
    expect(createdMessages[0].content).toContain('bash');
  });

  it('第一条真实 user 消息补写会话 title（runtime-context 快照不覆盖）', async () => {
    const titleUpdates: Array<{ query: any; update: any }> = [];
    const service = buildService({
      sessionModel: {
        findOneAndUpdate: () => ({ exec: async () => undefined }),
        updateOne: (query: any, update: any) => { titleUpdates.push({ query, update }); return { exec: async () => undefined }; },
      },
    });
    await service.ingest('agent-1', 's1', [
      { eventId: 'e-u1', type: 'user.message', timestamp: 't1', payload: { text: '执行器检测\n\n请检测执行器', source: 'user' } },
      { eventId: 'e-u2', type: 'user.message', timestamp: 't2', payload: { text: '<system-reminder>\n...', source: 'runtime-context', form: 'snapshot' } },
      { eventId: 'e-u3', type: 'user.message', timestamp: 't3', payload: { text: '第二轮任务', source: 'user' } },
    ]);
    // 只有首个真实 user 消息（source=user）写 title；runtime-context 与后续轮次都不覆盖
    expect(titleUpdates).toHaveLength(1);
    expect(titleUpdates[0].query).toEqual({ id: 's1' });
    expect(titleUpdates[0].update.$set.title).toBe('执行器检测');
  });
});
