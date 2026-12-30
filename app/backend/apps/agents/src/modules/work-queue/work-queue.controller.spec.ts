import { WorkQueueController } from './work-queue.controller';

describe('WorkQueueController', () => {
  it('GET :id/sessions 委托 listTaskSessions 返回执行会话（REQ-0263）', async () => {
    const sessions = [
      { sessionId: 's1', agentId: 'bot-1', status: 'active' },
      { sessionId: 's2', agentId: 'bot-1', status: 'completed' },
    ];
    const service = { listTaskSessions: jest.fn().mockResolvedValue(sessions) };
    const controller = new WorkQueueController(service as any);

    await expect(controller.sessions('task-1')).resolves.toEqual(sessions);
    expect(service.listTaskSessions).toHaveBeenCalledWith('task-1');
  });

  it('GET list 透传 assignee 负责人筛选参数（REQ-0278）', async () => {
    const result = { items: [], total: 0, page: 1, pageSize: 20 };
    const service = { list: jest.fn().mockResolvedValue(result) };
    const controller = new WorkQueueController(service as any);

    await expect(
      controller.list(undefined, undefined, undefined, 'emp-1', undefined, undefined, undefined, undefined, undefined, undefined, undefined),
    ).resolves.toEqual(result);
    expect(service.list).toHaveBeenCalledWith(
      expect.objectContaining({ assignee: 'emp-1' }),
    );
  });
});
