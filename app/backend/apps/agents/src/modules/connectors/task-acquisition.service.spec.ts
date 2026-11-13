import { TaskAcquisitionService } from './task-acquisition.service';

function buildService(overrides: {
  workQueue?: any;
  sessionService?: any;
  agentModel?: any;
  roleModel?: any;
} = {}) {
  const workQueue = overrides.workQueue || {
    listClaimable: async () => [],
    claimWithLease: async () => ({ outcome: 'claim_granted' }),
  };
  const sessionService = overrides.sessionService || {
    assertOwnedSession: async () => ({ sessionId: 's1', agentId: 'agent-1' }),
  };
  const agentModel = overrides.agentModel || {
    findOne: () => ({ exec: async () => ({ id: 'agent-1', roleId: 'role-architect' }) }),
  };
  const roleModel = overrides.roleModel || {
    findOne: () => ({ lean: () => ({ exec: async () => ({ code: 'technical-architect' }) }) }),
  };
  return new TaskAcquisitionService(workQueue, sessionService, agentModel, roleModel);
}

describe('TaskAcquisitionService', () => {
  it('listTasks 返回可领条目并映射 TaskAcquisition', async () => {
    const service = buildService({
      workQueue: {
        listClaimable: async () => [
          { id: 'task-1', type: 'task', title: '实现登录', description: '', status: 'pending' },
        ],
        claimWithLease: async () => ({}),
      },
    });
    const tasks = await service.listTasks('agent-1', 's1');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].taskId).toBe('task-1');
    expect(tasks[0].type).toBe('task');
  });

  it('claim 返回 ClaimResult（granted + lease）', async () => {
    const service = buildService({
      workQueue: {
        listClaimable: async () => [],
        claimWithLease: async () => ({
          outcome: 'claim_granted',
          lease: { expiresAt: '2026-01-01T00:00:00.000Z', ttlSecs: 1800 },
        }),
      },
    });
    const result = await service.claim('agent-1', 's1', 'task-1');
    expect(result.outcome).toBe('claim_granted');
    expect(result.lease?.ttlSecs).toBe(1800);
  });

  it('claim：session 归属不匹配由 assertOwnedSession 抛错（B4）', async () => {
    const service = buildService({
      sessionService: {
        assertOwnedSession: async () => {
          throw new Error('Session does not belong to agent');
        },
      },
    });
    await expect(service.claim('agent-1', 's1', 'task-1')).rejects.toThrow(/does not belong/);
  });
});
