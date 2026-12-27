import { TaskToolHandler } from './task-tool-handler.service';

describe('TaskToolHandler.update', () => {
  function createHandler() {
    const workQueueService = {
      get: jest.fn().mockResolvedValue({
        id: 'task-1',
        type: 'task',
        title: '原标题',
        description: '原描述',
        projectId: 'project-1',
        assignee: 'emp-1',
        priority: 'medium',
        dueAt: '2026-01-01T00:00:00.000Z',
        tags: ['old-tag'],
        skills: ['skill-1'],
        status: 'pending',
      }),
      update: jest.fn().mockResolvedValue({ id: 'task-1' }),
      run: jest.fn().mockResolvedValue({ id: 'task-1' }),
      assign: jest.fn().mockResolvedValue({ id: 'task-1' }),
      markBotCompleted: jest.fn().mockResolvedValue({ id: 'task-1' }),
      submit: jest.fn().mockResolvedValue({ id: 'task-1' }),
      cancel: jest.fn().mockResolvedValue({ id: 'task-1' }),
      reprocess: jest.fn().mockResolvedValue({ id: 'task-1' }),
      listTaskEvents: jest.fn().mockResolvedValue([
        { eventId: 'e1', type: 'tool.call', payload: { toolId: 'bash' } },
        { eventId: 'e2', type: 'tool.result', payload: { ok: true } },
      ]),
    };
    return { handler: new TaskToolHandler(workQueueService as any), workQueueService };
  }

  it('requires taskId', async () => {
    const { handler } = createHandler();
    await expect(handler.update({})).rejects.toThrow('task.update requires taskId');
  });

  it('只传 title 时保持其余字段原值（不清空）', async () => {
    const { handler, workQueueService } = createHandler();

    await handler.update({ taskId: 'task-1', title: '新标题' }, 'bot-1');

    expect(workQueueService.update).toHaveBeenCalledWith('task-1', {
      title: '新标题',
      description: '原描述',
      projectId: 'project-1',
      assignee: 'emp-1',
      groupSlug: null,
      priority: 'medium',
      dueAt: '2026-01-01T00:00:00.000Z',
      tags: ['old-tag'],
      skills: ['skill-1'],
    });
    expect(workQueueService.run).not.toHaveBeenCalled();
  });

  it('只传 status 时只做状态流转，不调用元信息更新', async () => {
    const { handler, workQueueService } = createHandler();

    await handler.update({ taskId: 'task-1', status: 'in-progress' }, 'bot-1');

    expect(workQueueService.run).toHaveBeenCalledWith('task-1', 'bot-1', {
      source: 'bot-mcp',
      actorType: 'bot',
      actorId: 'bot-1',
    });
    expect(workQueueService.update).not.toHaveBeenCalled();
  });

  it('status=awaiting-review 走 submit，status=cancelled 走 cancel', async () => {
    const { handler, workQueueService } = createHandler();

    await handler.update({ taskId: 'task-1', status: 'awaiting-review' });
    await handler.update({ taskId: 'task-1', status: 'cancelled' });

    expect(workQueueService.submit).toHaveBeenCalledWith('task-1', '', {
      source: 'bot-mcp',
      actorType: 'bot',
      actorId: '',
    });
    expect(workQueueService.cancel).toHaveBeenCalledWith('task-1', '', {
      source: 'bot-mcp',
      actorType: 'bot',
      actorId: '',
    });
  });

  it('status=bot-completed 无 note 报错（REQ-0256 完结证明必填）', async () => {
    const { handler, workQueueService } = createHandler();

    await expect(
      handler.update({ taskId: 'task-1', status: 'bot-completed' }, 'bot-1'),
    ).rejects.toThrow(/bot-completed requires non-empty note/);
    expect(workQueueService.markBotCompleted).not.toHaveBeenCalled();
  });

  it('status=bot-completed 携带 note 时经 markBotCompleted 自报（带 bot-mcp 审计）', async () => {
    const { handler, workQueueService } = createHandler();

    await handler.update({ taskId: 'task-1', status: 'bot-completed', note: '已实现并自测通过' }, 'bot-1');

    expect(workQueueService.markBotCompleted).toHaveBeenCalledWith(
      'task-1',
      'bot-1',
      '已实现并自测通过',
      { source: 'bot-mcp', actorType: 'bot', actorId: 'bot-1' },
    );
  });

  it('note 兼容旧 reason 字段（归一为 note）', async () => {
    const { handler, workQueueService } = createHandler();

    await handler.update({ taskId: 'task-1', status: 'bot-completed', reason: '旧字段完结说明' }, 'bot-1');

    expect(workQueueService.markBotCompleted).toHaveBeenCalledWith(
      'task-1',
      'bot-1',
      '旧字段完结说明',
      { source: 'bot-mcp', actorType: 'bot', actorId: 'bot-1' },
    );
  });

  it('非法 status 直接报错且不写任何数据', async () => {
    const { handler, workQueueService } = createHandler();

    await expect(handler.update({ taskId: 'task-1', status: 'done' })).rejects.toThrow(
      'task.update unsupported status: done',
    );
    expect(workQueueService.update).not.toHaveBeenCalled();
    expect(workQueueService.run).not.toHaveBeenCalled();
  });

  it('显式传空值可清空字段', async () => {
    const { handler, workQueueService } = createHandler();

    await handler.update({ taskId: 'task-1', assignee: null, tags: [] });

    expect(workQueueService.update).toHaveBeenCalledWith(
      'task-1',
      expect.objectContaining({ assignee: null, tags: [] }),
    );
  });

  it('mode=assign 需要 executorId，并委托 run 指派（硬约束由 work-queue 兜底）', async () => {
    const { handler, workQueueService } = createHandler();

    await expect(handler.update({ taskId: 'task-1', mode: 'assign' }, 'assistant-1')).rejects.toThrow(
      'task.update mode=assign requires executorId',
    );
    expect(workQueueService.run).not.toHaveBeenCalled();

    await handler.update({ taskId: 'task-1', mode: 'assign', executorId: 'bot-2' }, 'assistant-1');
    expect(workQueueService.run).toHaveBeenCalledWith('task-1', 'bot-2', {
      source: 'bot-mcp',
      actorType: 'bot',
      actorId: 'assistant-1',
    });
    expect(workQueueService.update).not.toHaveBeenCalled();
  });

  it('mode=preassign 需要 executorId，并委托 assign 预分配（保持 pending，不调用 run）', async () => {
    const { handler, workQueueService } = createHandler();

    await expect(handler.update({ taskId: 'task-1', mode: 'preassign' }, 'assistant-1')).rejects.toThrow(
      'task.update mode=preassign requires executorId',
    );
    expect(workQueueService.assign).not.toHaveBeenCalled();

    await handler.update({ taskId: 'task-1', mode: 'preassign', executorId: 'bot-2' }, 'assistant-1');
    expect(workQueueService.assign).toHaveBeenCalledWith('task-1', 'bot-2', 'assistant-1', {
      source: 'bot-mcp',
      actorType: 'bot',
      actorId: 'assistant-1',
    });
    expect(workQueueService.run).not.toHaveBeenCalled();
    expect(workQueueService.update).not.toHaveBeenCalled();
  });

  it('mode=reprocess 需要 note，并委托 reprocess 打回保留原 bot', async () => {
    const { handler, workQueueService } = createHandler();

    await expect(handler.update({ taskId: 'task-1', mode: 'reprocess' }, 'assistant-1')).rejects.toThrow(
      'task.update mode=reprocess requires non-empty note',
    );

    await handler.update({ taskId: 'task-1', mode: 'reprocess', note: '自测未通过' }, 'assistant-1');
    expect(workQueueService.reprocess).toHaveBeenCalledWith('task-1', 'assistant-1', '自测未通过', {
      source: 'bot-mcp',
      actorType: 'bot',
      actorId: 'assistant-1',
    });
  });

  it('mode=transition 需要 status；awaiting-review 走 submit', async () => {
    const { handler, workQueueService } = createHandler();

    await expect(handler.update({ taskId: 'task-1', mode: 'transition' }, 'assistant-1')).rejects.toThrow(
      'task.update mode=transition requires status',
    );
    await handler.update({ taskId: 'task-1', mode: 'transition', status: 'awaiting-review' }, 'assistant-1');
    expect(workQueueService.submit).toHaveBeenCalledWith('task-1', 'assistant-1', {
      source: 'bot-mcp',
      actorType: 'bot',
      actorId: 'assistant-1',
    });
  });

  it('mode=edit 只编辑元信息且拒绝 status；不支持 mode 报错', async () => {
    const { handler, workQueueService } = createHandler();

    await expect(
      handler.update({ taskId: 'task-1', mode: 'edit', status: 'cancelled' }),
    ).rejects.toThrow('task.update mode=edit does not accept status');
    await expect(handler.update({ taskId: 'task-1', mode: 'dispatch' })).rejects.toThrow(
      'task.update unsupported mode: dispatch',
    );

    await handler.update({ taskId: 'task-1', mode: 'edit', title: '新标题' }, 'assistant-1');
    expect(workQueueService.update).toHaveBeenCalledWith('task-1', expect.objectContaining({ title: '新标题' }));
    expect(workQueueService.cancel).not.toHaveBeenCalled();
  });

  it('toSummary 输出 planId 与 groupSlug', async () => {
    const { handler, workQueueService } = createHandler();
    workQueueService.get.mockResolvedValue({
      id: 'task-1',
      type: 'task',
      title: 'T',
      description: '',
      status: 'pending',
      executorId: null,
      projectId: 'project-1',
      planId: 'plan-1',
      groupSlug: 'PLAN-0306',
    });

    const result = await handler.update({ taskId: 'task-1', title: '新标题' }, 'bot-1');

    expect(result.planId).toBe('plan-1');
    expect(result.groupSlug).toBe('PLAN-0306');
  });
});

describe('TaskToolHandler.get（REQ-0261 完工核验依据）', () => {
  function createHandler() {
    const workQueueService = {
      get: jest.fn().mockResolvedValue({
        id: 'task-1',
        type: 'task',
        title: 'T',
        description: '',
        status: 'bot-completed',
        executorId: 'bot-1',
        history: [
          { action: 'created', note: '' },
          { action: 'continued', note: '上次打回原因' },
          { action: 'bot-completed', note: '已实现并自测通过' },
          { action: 'continued', note: '本轮打回' },
        ],
      }),
      listTaskEvents: jest.fn().mockResolvedValue([
        { eventId: 'e1', type: 'tool.call', payload: { toolId: 'bash' } },
      ]),
    };
    return { handler: new TaskToolHandler(workQueueService as any), workQueueService };
  }

  it('返回 history 与最近一条 bot-completed 完结证明 completionNote', async () => {
    const { handler, workQueueService } = createHandler();

    const result = await handler.get({ taskId: 'task-1' });

    expect(result.id).toBe('task-1');
    expect(result.status).toBe('bot-completed');
    expect(result.history).toHaveLength(4);
    expect(result.completionNote).toBe('已实现并自测通过');
    expect(result.events).toBeUndefined();
    expect(workQueueService.listTaskEvents).not.toHaveBeenCalled();
  });

  it('includeEvents=true 时附带任务工作记录（tool.call/tool.result 轨迹）', async () => {
    const { handler, workQueueService } = createHandler();

    const result = await handler.get({ taskId: 'task-1', includeEvents: true });

    expect(workQueueService.listTaskEvents).toHaveBeenCalledWith('task-1');
    expect(result.events).toEqual([{ eventId: 'e1', type: 'tool.call', payload: { toolId: 'bash' } }]);
  });

  it('缺少 taskId 报错', async () => {
    const { handler } = createHandler();
    await expect(handler.get({})).rejects.toThrow('task.get requires taskId');
  });
});
