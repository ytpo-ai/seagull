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
      markBotCompleted: jest.fn().mockResolvedValue({ id: 'task-1' }),
      submit: jest.fn().mockResolvedValue({ id: 'task-1' }),
      cancel: jest.fn().mockResolvedValue({ id: 'task-1' }),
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
});
