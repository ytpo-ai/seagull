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
});
