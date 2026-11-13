import { WorkQueueService } from './work-queue.service';
import type { WorkItemDocument } from '../../schemas/work-item.schema';

function item(overrides: Record<string, unknown> = {}): WorkItemDocument {
  return {
    id: 'item-1',
    type: 'task',
    title: '实现登录',
    description: '',
    status: 'pending',
    owner: null,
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
  return new WorkQueueService(model);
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
      service.claim('item-1', { owner: 'engineer-1', roleTier: 'executor' }),
    ).rejects.toThrow(/cannot claim requirement/);
  });

  it('claim：执行层领取任务 → in-progress 且 owner 设置（claimTargetStatus）', async () => {
    const target = item({ type: 'task', status: 'in-progress', owner: 'engineer-1' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
      findOneAndUpdateResult: target,
    });
    const claimed = await service.claim('item-1', { owner: 'engineer-1', roleTier: 'executor' });
    expect(claimed.status).toBe('in-progress');
    expect(claimed.owner).toBe('engineer-1');
  });

  it('claim：已被领取时原子更新返回 null → Conflict（S4 双领）', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
      findOneAndUpdateResult: null,
    });
    await expect(
      service.claim('item-1', { owner: 'engineer-2', roleTier: 'executor' }),
    ).rejects.toThrow(/already claimed/);
  });

  it('accept：非验收人验收被拒（D-028）', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'awaiting-review', acceptedBy: 'qa-1' }),
    });
    await expect(service.accept('item-1', 'other')).rejects.toThrow(/Only acceptor/);
  });

  it('accept：验收人验收 → accepted（D-028）', async () => {
    const accepted = item({ type: 'task', status: 'accepted', owner: 'engineer-1', acceptedBy: 'qa-1' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'awaiting-review', acceptedBy: 'qa-1' }),
      findOneAndUpdateResult: accepted,
      countResult: 0,
    });
    const result = await service.accept('item-1', 'qa-1');
    expect(result.status).toBe('accepted');
  });

  it('非法迁移被拒（pending → accepted）', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
    });
    await expect(service.accept('item-1', 'qa-1')).rejects.toThrow(/Invalid transition/);
  });

  it('sweepStalled 重派停滞的 planning/in-progress 条目（S2）', async () => {
    const stalled = item({ status: 'in-progress', owner: 'engineer-1' });
    let reassignCalled = false;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => null }),
      find: () => ({ exec: async () => [stalled] }),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({
        exec: async () => {
          reassignCalled = true;
          return { ...stalled, status: 'pending', owner: null };
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = new WorkQueueService(model);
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

  describe('claimWithLease', () => {
    function buildLeaseService(opts: {
      findOneResults: any[]; // 依次返回的 findOne 结果（get 多次调用）
      findOneAndUpdateResult?: any;
    }) {
      let findOneCall = 0;
      const model: any = {
        create: async (doc: any) => doc,
        findOne: () => ({
          exec: async () => {
            const r = opts.findOneResults[Math.min(findOneCall, opts.findOneResults.length - 1)];
            findOneCall += 1;
            return r;
          },
        }),
        find: () => chainableFind([]),
        countDocuments: () => ({ exec: async () => 0 }),
        findOneAndUpdate: () => ({ exec: async () => opts.findOneAndUpdateResult ?? null }),
        updateOne: () => ({ exec: async () => undefined }),
      };
      return new WorkQueueService(model);
    }

    it('pending 无人领 → claim_granted + lease', async () => {
      const service = buildLeaseService({
        findOneResults: [item({ type: 'task', status: 'pending', owner: null })],
        findOneAndUpdateResult: { ...item({ type: 'task', status: 'in-progress', owner: 'a1' }), leaseExpiresAt: new Date() },
      });
      const result = await service.claimWithLease('item-1', { owner: 'a1', roleTier: 'executor' });
      expect(result.outcome).toBe('claim_granted');
      expect(result.lease?.ttlSecs).toBe(1800);
    });

    it('已被他人持有且租约未过期 → claim_refused（返回当前 owner）', async () => {
      const service = buildLeaseService({
        findOneResults: [
          item({ type: 'task', status: 'in-progress', owner: 'a1', leaseExpiresAt: new Date(Date.now() + 100000) }),
          item({ type: 'task', status: 'in-progress', owner: 'a1', leaseExpiresAt: new Date(Date.now() + 100000) }),
        ],
        findOneAndUpdateResult: null,
      });
      const result = await service.claimWithLease('item-1', { owner: 'a2', roleTier: 'executor' });
      expect(result.outcome).toBe('claim_refused');
      expect(result.currentOwner).toBe('a1');
    });

    it('已被他人持有但租约过期 → 回收并 claim_granted', async () => {
      const reclaimed = { ...item({ type: 'task', status: 'in-progress', owner: 'a2' }), leaseExpiresAt: new Date() };
      const service = buildLeaseService({
        findOneResults: [
          item({ type: 'task', status: 'in-progress', owner: 'a1', leaseExpiresAt: new Date(Date.now() - 1000) }),
          item({ type: 'task', status: 'in-progress', owner: 'a1', leaseExpiresAt: new Date(Date.now() - 1000) }),
        ],
        findOneAndUpdateResult: reclaimed,
      });
      const result = await service.claimWithLease('item-1', { owner: 'a2', roleTier: 'executor' });
      expect(result.outcome).toBe('claim_granted');
    });
  });
});
