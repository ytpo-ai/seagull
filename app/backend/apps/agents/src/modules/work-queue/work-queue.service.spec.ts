import { WorkQueueService } from './work-queue.service';
import type { WorkItemDocument } from '../../schemas/work-item.schema';

function item(overrides: Record<string, unknown> = {}): WorkItemDocument {
  return {
    id: 'item-1',
    type: 'task',
    title: '实现登录',
    description: '',
    status: 'pending',
    executorId: null,
    parentId: undefined,
    history: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as unknown as WorkItemDocument;
}

/** 构造可链式 sort/skip/limit 的 find mock（兼容 list 与 listClaimable 的调用链） */
function chainableFind(result: any[]) {
  const chain: any = { exec: async () => result };
  chain.sort = () => chain;
  chain.skip = () => chain;
  chain.limit = () => chain;
  return chain;
}

/** 构造可链式 sort/limit/lean 的 connector event find mock */
function buildEventModel(result: any[] = []): any {
  const chain: any = { exec: async () => result };
  chain.sort = () => chain;
  chain.limit = () => chain;
  chain.lean = () => chain;
  return { find: () => chain };
}

function buildService(overrides: {
  findOneResult?: any;
  findOneAndUpdateResult?: any;
  findResult?: any[];
  countResult?: number;
} = {}) {
  const model: any = {
    create: async (doc: any) => ({ ...doc, _id: 'mongo-id' }),
    findOne: () => ({ exec: async () => overrides.findOneResult ?? null }),
    find: () => chainableFind(overrides.findResult ?? []),
    countDocuments: () => ({ exec: async () => overrides.countResult ?? 0 }),
    findOneAndUpdate: () => ({
      exec: async () => overrides.findOneAndUpdateResult ?? null,
    }),
    updateOne: () => ({ exec: async () => undefined }),
  };
  return new WorkQueueService(model, buildEventModel());
}

describe('WorkQueueService', () => {
  it('create 创建 pending 需求并写 history created', async () => {
    const service = buildService();
    const doc = await service.create({
      type: 'requirement',
      title: '搭建控制平面',
      createdBy: 'human-1',
      projectId: 'proj-1',
    });
    expect(doc.type).toBe('requirement');
    expect(doc.status).toBe('pending');
    expect(doc.id).toBeTruthy();
    expect(doc.history).toHaveLength(1);
    expect(doc.history[0].action).toBe('created');
  });

  it('claim：执行层不可领取需求（D-005/D-032）', async () => {
    const service = buildService({ findOneResult: item({ type: 'requirement' }) });
    await expect(
      service.claim('item-1', { executorId: 'engineer-1', roleTier: 'executor' }),
    ).rejects.toThrow(/cannot claim requirement/);
  });

  it('claim：执行层领取任务 → in-progress 且 executorId 设置（claimTargetStatus）', async () => {
    const target = item({ type: 'task', status: 'in-progress', executorId: 'engineer-1' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
      findOneAndUpdateResult: target,
    });
    const claimed = await service.claim('item-1', { executorId: 'engineer-1', roleTier: 'executor' });
    expect(claimed.status).toBe('in-progress');
    expect(claimed.executorId).toBe('engineer-1');
  });

  it('claim：已被领取时原子更新返回 null → Conflict（S4 双领）', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
      findOneAndUpdateResult: null,
    });
    await expect(
      service.claim('item-1', { executorId: 'engineer-2', roleTier: 'executor' }),
    ).rejects.toThrow(/already claimed/);
  });

  it('accept：非验收人验收被拒（D-028）', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'awaiting-review', assignee: 'qa-1' }),
    });
    await expect(service.accept('item-1', 'other')).rejects.toThrow(/Only assignee/);
  });

  it('accept：验收人验收 → done（resolution=accepted）', async () => {
    const accepted = item({ type: 'task', status: 'done', executorId: 'engineer-1', assignee: 'qa-1', resolution: 'accepted' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'awaiting-review', assignee: 'qa-1' }),
      findOneAndUpdateResult: accepted,
      countResult: 0,
    });
    const result = await service.accept('item-1', 'qa-1');
    expect(result.status).toBe('done');
    expect(result.resolution).toBe('accepted');
  });

  it('reject：验收人驳回 → done（resolution=rejected，完成）', async () => {
    const rejected = item({ type: 'task', status: 'done', executorId: 'engineer-1', assignee: 'qa-1', resolution: 'rejected' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'awaiting-review', assignee: 'qa-1' }),
      findOneAndUpdateResult: rejected,
    });
    const result = await service.reject('item-1', 'qa-1');
    expect(result.status).toBe('done');
    expect(result.resolution).toBe('rejected');
  });

  it('continue：需继续 → in-progress（history action=continued）', async () => {
    const continued = item({ type: 'task', status: 'in-progress', executorId: 'engineer-1' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'awaiting-review', executorId: 'engineer-1' }),
      findOneAndUpdateResult: continued,
    });
    const result = await service.continue('item-1', 'qa-1');
    expect(result.status).toBe('in-progress');
  });

  it('非法迁移被拒（pending → done）', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
    });
    await expect(service.accept('item-1', 'qa-1')).rejects.toThrow(/Invalid transition/);
  });

  it('sweepStalled 重派停滞的 planning/in-progress 条目（S2）', async () => {
    const stalled = item({ status: 'in-progress', executorId: 'engineer-1' });
    let reassignCalled = false;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => null }),
      find: () => ({ exec: async () => [stalled] }),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({
        exec: async () => {
          reassignCalled = true;
          return { ...stalled, status: 'pending', executorId: null };
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = new WorkQueueService(model, buildEventModel());
    const n = await service.sweepStalled();
    expect(n).toBe(1);
    expect(reassignCalled).toBe(true);
  });

  it('listClaimable 按职级过滤可领条目', async () => {
    const service = buildService({
      findResult: [
        item({ id: 'req-1', type: 'requirement' }),
        item({ id: 'task-1', type: 'task' }),
      ],
    });
    const items = await service.listClaimable({ roleTier: 'executor' });
    expect(items.map((i) => i.id)).toEqual(['task-1']);
  });

  it('listForEmployee：executorId 归属任一 bot 或未分配且负责人为该员工', async () => {
    let capturedQuery: any = null;
    const rows = [
      item({ id: 't1', executorId: 'bot-1', status: 'in-progress' }),
      item({ id: 't2', executorId: null, assignee: 'emp-a', status: 'pending' }),
    ];
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => null }),
      find: (query: any) => {
        capturedQuery = query;
        return { sort: () => ({ limit: () => ({ exec: async () => rows }) }) };
      },
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = new WorkQueueService(model, buildEventModel());
    const result = await service.listForEmployee(['bot-1'], 'emp-a');
    expect(result).toHaveLength(2);
    expect(capturedQuery.status).toEqual({
      $in: ['pending', 'planning', 'planned', 'in-progress', 'awaiting-review', 'blocked', 'done'],
    });
    expect(capturedQuery.$or).toEqual([
      { executorId: { $in: ['bot-1'] } },
      { executorId: { $in: [null, ''] }, assignee: 'emp-a' },
    ]);
  });

  it('listForEmployee：无 executorIds 且无 employeeId 时返回空列表', async () => {
    const service = buildService();
    expect(await service.listForEmployee([], '')).toEqual([]);
  });

  it('run：任务 pending → in-progress 且 executorId 设为执行 bot', async () => {
    const target = item({ type: 'task', status: 'in-progress', executorId: 'bot-1' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
      findOneAndUpdateResult: target,
    });
    const run = await service.run('item-1', 'bot-1');
    expect(run.status).toBe('in-progress');
    expect(run.executorId).toBe('bot-1');
  });

  it('run：需求不能执行', async () => {
    const service = buildService({ findOneResult: item({ type: 'requirement' }) });
    await expect(service.run('item-1', 'bot-1')).rejects.toThrow(/Only task can be run/);
  });

  it('run：终态任务不能执行', async () => {
    const service = buildService({ findOneResult: item({ type: 'task', status: 'done' }) });
    await expect(service.run('item-1', 'bot-1')).rejects.toThrow(/cannot be run/);
  });

  it('listTaskEvents：按 taskId 返回回传事件（时间升序）', async () => {
    const events = [
      { eventId: 'e1', sessionId: 's1', agentId: 'bot-1', type: 'tool.call', timestamp: '2026-11-16T10:00:00Z', payload: { toolId: 'x' } },
      { eventId: 'e2', sessionId: 's1', agentId: 'bot-1', type: 'tool.result', timestamp: '2026-11-16T10:00:01Z', payload: { ok: true } },
    ];
    const service = new WorkQueueService({} as any, buildEventModel(events));
    const result = await service.listTaskEvents('task-1');
    expect(result.map((e) => e.type)).toEqual(['tool.call', 'tool.result']);
    expect(result[0].eventId).toBe('e1');
  });
});
