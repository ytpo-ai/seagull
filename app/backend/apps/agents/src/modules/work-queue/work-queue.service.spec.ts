import { WorkQueueService } from './work-queue.service';
import type { WorkItemDocument } from '../../schemas/work-item.schema';

/** REQ-0255：task 编号取号用的 InternalApiClient mock（缺省返回 seq=1、slug=proj-1）。 */
function mockInternalApiClient(overrides: { reserveResult?: any } = {}) {
  return {
    reserveNumber: jest.fn().mockResolvedValue(
      overrides.reserveResult ?? {
        projectId: 'proj-1',
        kind: 'task',
        startSeq: 1,
        endSeq: 1,
        numbers: ['1'],
        slug: 'proj-1',
      },
    ),
  } as any;
}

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

/** REQ-0260：run 硬约束校验用的 seat_claims / agent_bots / connector_sessions mock 工厂。 */
function buildSeatClaimModel(claim: any = { id: 'claim-1', agentBotId: 'bot-1', employeeId: 'emp-1' }): any {
  return { findOne: () => ({ lean: () => ({ exec: async () => claim }) }) };
}

function buildAgentModel(agent: any = { id: 'bot-1', isActive: true }): any {
  return { findOne: () => ({ lean: () => ({ exec: async () => agent }) }) };
}

function buildConnectorSessionModel(activeCount = 0, sessions: any[] = []): any {
  const chain: any = { exec: async () => sessions };
  chain.sort = () => chain;
  chain.lean = () => chain;
  return {
    countDocuments: () => ({ exec: async () => activeCount }),
    find: () => chain,
  };
}

function createWorkQueueService(
  model: any,
  eventModel: any,
  innerMessageModel: any,
  skillModel: any,
  internalApiClient: any,
  overrides: { claim?: any; agent?: any; activeSessions?: number; sessions?: any[] } = {},
): WorkQueueService {
  return new WorkQueueService(
    model,
    eventModel,
    innerMessageModel,
    skillModel,
    internalApiClient,
    buildSeatClaimModel(overrides.claim),
    buildConnectorSessionModel(overrides.activeSessions, overrides.sessions),
    buildAgentModel(overrides.agent),
  );
}

function buildService(overrides: {
  findOneResult?: any;
  findOneAndUpdateResult?: any;
  findResult?: any[];
  countResult?: number;
  onInnerMessageCreate?: (doc: any) => void;
  onUpdate?: (update: any) => void;
  claim?: any;
  agent?: any;
  activeSessions?: number;
  sessions?: any[];
} = {}) {
  const model: any = {
    create: async (doc: any) => ({ ...doc, _id: 'mongo-id' }),
    findOne: () => ({ exec: async () => overrides.findOneResult ?? null }),
    find: () => chainableFind(overrides.findResult ?? []),
    countDocuments: () => ({ exec: async () => overrides.countResult ?? 0 }),
    findOneAndUpdate: (_query: any, update: any) => ({
      exec: async () => {
        overrides.onUpdate?.(update);
        return overrides.findOneAndUpdateResult ?? null;
      },
    }),
    updateOne: () => ({ exec: async () => undefined }),
  };
  const innerMessageModel: any = {
    create: async (doc: any) => {
      overrides.onInnerMessageCreate?.(doc);
      return { ...doc, _id: 'msg-id' };
    },
  };
  return createWorkQueueService(model, buildEventModel(), innerMessageModel, {} as any, mockInternalApiClient(), {
    claim: overrides.claim,
    agent: overrides.agent,
    activeSessions: overrides.activeSessions,
    sessions: overrides.sessions,
  });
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
    expect(doc.history[0].status).toBe('pending');
  });

  it('create：任务指定执行者 = 预分配，初始态 pending（D2，非 in-progress）', async () => {
    const service = buildService();
    const doc = await service.create({
      type: 'task',
      title: '实现登录',
      createdBy: 'human-1',
      projectId: 'proj-1',
      executorId: 'bot-1',
    });
    expect(doc.status).toBe('pending');
    expect(doc.executorId).toBe('bot-1');
    expect(doc.history).toHaveLength(1);
    expect(doc.history[0].action).toBe('assigned');
    expect(doc.history[0].status).toBe('pending');
  });

  it('create：任务未指定项目时抛错', async () => {
    const service = buildService();
    await expect(
      service.create({ type: 'task', title: '实现登录', createdBy: 'human-1' }),
    ).rejects.toThrow(/projectId/);
  });

  it('create：需求忽略 executorId（executorId 恒 null）', async () => {
    const service = buildService();
    const doc = await service.create({
      type: 'requirement',
      title: '搭建控制平面',
      createdBy: 'human-1',
      executorId: 'bot-1',
    });
    expect(doc.status).toBe('pending');
    expect(doc.executorId).toBeNull();
  });

  it('create：task 自动生成编号（REQ-0255，slug-A0001）', async () => {
    let captured: any = null;
    const model: any = {
      create: async (doc: any) => {
        captured = doc;
        return { ...doc, _id: 'mongo-id' };
      },
      findOne: () => ({ exec: async () => null }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(
      model,
      buildEventModel(),
      { create: async () => undefined } as any,
      {} as any,
      mockInternalApiClient({ reserveResult: { startSeq: 1, slug: 'seagull' } }),
    );
    const doc = await service.create({ type: 'task', title: '实现登录', projectId: 'proj-1' });
    expect(doc.number).toBe('seagull-A0001');
    expect(captured.number).toBe('seagull-A0001');
  });

  it('create：requirement 不编号（REQ-0255）', async () => {
    let captured: any = null;
    const model: any = {
      create: async (doc: any) => {
        captured = doc;
        return { ...doc, _id: 'mongo-id' };
      },
      findOne: () => ({ exec: async () => null }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(
      model,
      buildEventModel(),
      { create: async () => undefined } as any,
      {} as any,
      mockInternalApiClient(),
    );
    const doc = await service.create({ type: 'requirement', title: '搭建控制平面', projectId: 'proj-1' });
    expect(doc.number).toBeUndefined();
    expect(captured).not.toHaveProperty('number');
  });

  it('create：编号电子表进位（9999→A9999，10000→B0001）', async () => {
    let captured: any = null;
    const model: any = {
      create: async (doc: any) => {
        captured = doc;
        return { ...doc, _id: 'mongo-id' };
      },
      findOne: () => ({ exec: async () => null }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(
      model,
      buildEventModel(),
      { create: async () => undefined } as any,
      {} as any,
      mockInternalApiClient({ reserveResult: { startSeq: 9999, slug: 'seagull' } }),
    );
    const a9999 = await service.create({ type: 'task', title: 't', projectId: 'proj-1' });
    expect(a9999.number).toBe('seagull-A9999');

    const service2 = createWorkQueueService(
      model,
      buildEventModel(),
      { create: async () => undefined } as any,
      {} as any,
      mockInternalApiClient({ reserveResult: { startSeq: 10000, slug: 'seagull' } }),
    );
    const b0001 = await service2.create({ type: 'task', title: 't', projectId: 'proj-1' });
    expect(b0001.number).toBe('seagull-B0001');
    expect(captured.number).toBe('seagull-B0001');
  });

  it('create：编号容量超限报错（startSeq > 26×9999）', async () => {
    const model: any = {
      create: async (doc: any) => ({ ...doc, _id: 'mongo-id' }),
      findOne: () => ({ exec: async () => null }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(
      model,
      buildEventModel(),
      { create: async () => undefined } as any,
      {} as any,
      mockInternalApiClient({ reserveResult: { startSeq: 26 * 9999 + 1, slug: 'seagull' } }),
    );
    await expect(service.create({ type: 'task', title: 't', projectId: 'proj-1' })).rejects.toThrow(
      /capacity exceeded/,
    );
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

  it('reject：携带驳回理由写入 history（REQ-011）', async () => {
    let capturedUpdate: any = null;
    const rejected = item({ type: 'task', status: 'done', assignee: 'qa-1', resolution: 'rejected' });
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => item({ type: 'task', status: 'awaiting-review', assignee: 'qa-1' }) }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_q: any, update: any) => ({
        exec: async () => {
          capturedUpdate = update;
          return rejected;
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    await service.reject('item-1', 'qa-1', '实现不符合规格');
    expect(capturedUpdate.$push.history.reason).toBe('实现不符合规格');
    expect(capturedUpdate.$push.history.status).toBe('done');
    expect(capturedUpdate.$set.resolution).toBe('rejected');
  });

  it('block：只翻转 isBlocked 标志，status 保留进度，reason 写入 history（方案 A）', async () => {
    let capturedUpdate: any = null;
    const blocked = item({ type: 'task', status: 'in-progress', executorId: 'bot-1', isBlocked: true, blockReason: '依赖阻塞' });
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => item({ type: 'task', status: 'in-progress', executorId: 'bot-1' }) }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_q: any, update: any) => ({
        exec: async () => {
          capturedUpdate = update;
          return blocked;
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    const result = await service.block('item-1', 'human-1', '依赖阻塞');
    expect(result.status).toBe('in-progress');
    expect(result.isBlocked).toBe(true);
    expect(capturedUpdate.$set.isBlocked).toBe(true);
    expect(capturedUpdate.$set.blockReason).toBe('依赖阻塞');
    expect(capturedUpdate.$push.history.action).toBe('blocked');
    expect(capturedUpdate.$push.history.reason).toBe('依赖阻塞');
    expect(capturedUpdate.$push.history.status).toBe('in-progress');
  });

  it('unblock：只翻转 isBlocked 标志，status 不变', async () => {
    let capturedUpdate: any = null;
    const unblocked = item({ type: 'task', status: 'in-progress', executorId: 'bot-1', isBlocked: false });
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => item({ type: 'task', status: 'in-progress', executorId: 'bot-1', isBlocked: true, blockReason: '依赖阻塞' }) }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_q: any, update: any) => ({
        exec: async () => {
          capturedUpdate = update;
          return unblocked;
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    const result = await service.unblock('item-1', 'human-1');
    expect(result.status).toBe('in-progress');
    expect(result.isBlocked).toBe(false);
    expect(capturedUpdate.$set.isBlocked).toBe(false);
    expect(capturedUpdate.$push.history.action).toBe('unblocked');
    expect(capturedUpdate.$push.history.status).toBe('in-progress');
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

  it('submit / accept / continue 不转移归属：不写 executorId，保留执行 bot', async () => {
    const updates: any[] = [];
    const statuses = ['bot-completed', 'awaiting-review', 'awaiting-review'];
    let call = 0;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({
        exec: async () => item({ type: 'task', status: statuses[call++], executorId: 'bot-1', assignee: 'qa-1' }),
      }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_q: any, update: any) => ({
        exec: async () => {
          updates.push(update);
          return item({ type: 'task', executorId: 'bot-1', assignee: 'qa-1' });
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    await service.submit('item-1', 'qa-1');
    await service.accept('item-1', 'qa-1');
    await service.continue('item-1', 'qa-1');
    expect(updates).toHaveLength(3);
    expect(updates.map((update) => update.$push.history.action)).toEqual(['submitted', 'accepted', 'continued']);
    expect(updates.map((update) => update.$push.history.status)).toEqual([
      'awaiting-review',
      'done',
      'in-progress',
    ]);
    for (const update of updates) {
      expect(update.$set).not.toHaveProperty('executorId');
      expect(update.$push.history).not.toHaveProperty('from');
      expect(update.$push.history).not.toHaveProperty('to');
    }
  });

  it('submit：bot-completed → awaiting-review', async () => {
    const submitted = item({ type: 'task', status: 'awaiting-review', executorId: 'engineer-1' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'bot-completed', executorId: 'engineer-1' }),
      findOneAndUpdateResult: submitted,
    });
    const result = await service.submit('item-1', 'engineer-1');
    expect(result.status).toBe('awaiting-review');
  });

  it('submit：in-progress 直接提交被拒（严格：先 bot 完成）', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'in-progress', executorId: 'engineer-1' }),
    });
    await expect(service.submit('item-1', 'engineer-1')).rejects.toThrow(/Invalid transition/);
  });

  it('markBotCompleted：in-progress → bot-completed', async () => {
    const target = item({ type: 'task', status: 'bot-completed', executorId: 'bot-1' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'in-progress', executorId: 'bot-1' }),
      findOneAndUpdateResult: target,
    });
    const result = await service.markBotCompleted('item-1', 'bot-1');
    expect(result.status).toBe('bot-completed');
  });

  it('markBotCompleted：非 in-progress 幂等不回退', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'awaiting-review', executorId: 'bot-1' }),
    });
    const result = await service.markBotCompleted('item-1', 'bot-1');
    expect(result.status).toBe('awaiting-review');
  });

  it('markBotCompleted：需求不能 bot-completed', async () => {
    const service = buildService({ findOneResult: item({ type: 'requirement', status: 'in-progress' }) });
    await expect(service.markBotCompleted('item-1', 'bot-1')).rejects.toThrow(/Only task can be bot-completed/);
  });

  it('markBotCompleted：note 与 bot-mcp 审计写入 history（REQ-0256）', async () => {
    let capturedUpdate: any = null;
    const target = item({ type: 'task', status: 'bot-completed', executorId: 'bot-1' });
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => item({ type: 'task', status: 'in-progress', executorId: 'bot-1' }) }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_q: any, update: any) => ({
        exec: async () => {
          capturedUpdate = update;
          return target;
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    await service.markBotCompleted('item-1', 'bot-1', '完成并自测', { source: 'bot-mcp', actorType: 'bot', actorId: 'bot-1' });
    expect(capturedUpdate.$push.history.note).toBe('完成并自测');
    expect(capturedUpdate.$push.history.source).toBe('bot-mcp');
    expect(capturedUpdate.$push.history.actorType).toBe('bot');
    expect(capturedUpdate.$push.history.actorId).toBe('bot-1');
    expect(capturedUpdate.$push.history.status).toBe('bot-completed');
  });

  it('accept：history 审计记 human-api + 触发人 ID（REQ-0256）', async () => {
    let capturedUpdate: any = null;
    const accepted = item({ type: 'task', status: 'done', assignee: 'qa-1', resolution: 'accepted' });
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => item({ type: 'task', status: 'awaiting-review', assignee: 'qa-1' }) }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_q: any, update: any) => ({
        exec: async () => {
          capturedUpdate = update;
          return accepted;
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    await service.accept('item-1', 'qa-1', '', { source: 'human-api', actorType: 'human', actorId: 'qa-1' });
    expect(capturedUpdate.$push.history.source).toBe('human-api');
    expect(capturedUpdate.$push.history.actorType).toBe('human');
    expect(capturedUpdate.$push.history.actorId).toBe('qa-1');
    expect(capturedUpdate.$push.history.note).toBe('');
    expect(capturedUpdate.$push.history.status).toBe('done');
  });

  it('非法迁移被拒（pending → done）', async () => {
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
    });
    await expect(service.accept('item-1', 'qa-1')).rejects.toThrow(/Invalid transition/);
  });

  it('sweepStalled 重派停滞的 in-progress 条目（S2）', async () => {
    const stalled = item({ status: 'in-progress', executorId: 'engineer-1' });
    let reassignCalled = false;
    let capturedUpdate: any = null;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => null }),
      find: () => ({ exec: async () => [stalled] }),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_q: any, update: any) => ({
        exec: async () => {
          reassignCalled = true;
          capturedUpdate = update;
          return { ...stalled, status: 'pending', executorId: null };
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    const n = await service.sweepStalled();
    expect(n).toBe(1);
    expect(reassignCalled).toBe(true);
    expect(capturedUpdate.$set.status).toBe('pending');
    expect(capturedUpdate.$set.executorId).toBeNull();
    expect(capturedUpdate.$set.autoRetryCount).toBe(1);
    expect(capturedUpdate.$push.history.action).toBe('stalled-reassign');
    expect(capturedUpdate.$push.history.status).toBe('pending');
  });

  it('sweepStalled 已重派过的停滞条目不再重派，标记阻塞等人工（REQ-0275）', async () => {
    const stalled = item({ status: 'in-progress', executorId: 'engineer-1', autoRetryCount: 1 });
    let capturedUpdate: any = null;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => null }),
      find: () => ({ exec: async () => [stalled] }),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_q: any, update: any) => ({
        exec: async () => {
          capturedUpdate = update;
          return stalled;
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    const n = await service.sweepStalled();
    expect(n).toBe(0);
    expect(capturedUpdate.$set.isBlocked).toBe(true);
    expect(capturedUpdate.$set.blockReason).toBeTruthy();
    expect(capturedUpdate.$set.status).toBeUndefined();
    expect(capturedUpdate.$set.executorId).toBeUndefined();
    expect(capturedUpdate.$push.history.action).toBe('blocked');
    expect(capturedUpdate.$push.history.source).toBe('system');
    expect(capturedUpdate.$push.history.actorType).toBe('system');
    expect(capturedUpdate.$push.history.status).toBe('in-progress');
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

  it('listForEmployee：executorId 归属任一 bot 或负责人为该员工（不看当前执行者）', async () => {
    let capturedQuery: any = null;
    const rows = [
      item({ id: 't1', executorId: 'bot-1', status: 'in-progress' }),
      item({ id: 't2', executorId: null, assignee: 'emp-a', status: 'pending' }),
      item({ id: 't3', executorId: 'emp-a', assignee: 'emp-a', status: 'done' }),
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
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    const result = await service.listForEmployee(['bot-1'], 'emp-a');
    expect(result).toHaveLength(3);
    expect(capturedQuery.status).toEqual({
      $in: ['pending', 'in-progress', 'bot-completed', 'awaiting-review', 'done'],
    });
    expect(capturedQuery.$or).toEqual([
      { executorId: { $in: ['bot-1'] } },
      { assignee: 'emp-a' },
    ]);
  });

  it('listForEmployee：无 executorIds 且无 employeeId 时返回空列表', async () => {
    const service = buildService();
    expect(await service.listForEmployee([], '')).toEqual([]);
  });

  it('listPoolTasks：仅返回可见项目内的未分配任务（type=task 且 assignee/executorId 均空）', async () => {
    let capturedQuery: any = null;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => null }),
      find: (query: any) => {
        capturedQuery = query;
        return { sort: () => ({ limit: () => ({ exec: async () => [item({ id: 'p1', projectId: 'proj-1' })] }) }) };
      },
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    const result = await service.listPoolTasks(['proj-1', 'proj-2']);
    expect(result).toHaveLength(1);
    expect(capturedQuery).toEqual({
      type: 'task',
      status: { $ne: 'cancelled' },
      assignee: { $in: [null, ''] },
      executorId: { $in: [null, ''] },
      projectId: { $in: ['proj-1', 'proj-2'] },
    });
  });

  it('listPoolTasks：无可见项目时返回空列表', async () => {
    const service = buildService();
    expect(await service.listPoolTasks([])).toEqual([]);
  });

  it('run：任务 pending → in-progress 且 executorId 设为执行 bot', async () => {
    const target = item({ type: 'task', status: 'in-progress', executorId: 'bot-1' });
    let capturedUpdate: any = null;
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
      findOneAndUpdateResult: target,
      onUpdate: (update) => {
        capturedUpdate = update;
      },
    });
    const run = await service.run('item-1', 'bot-1');
    expect(run.status).toBe('in-progress');
    expect(run.executorId).toBe('bot-1');
    expect(capturedUpdate.$push.history.status).toBe('in-progress');
    expect(capturedUpdate.$push.history.action).toBe('run');
    expect(capturedUpdate.$push.history.actorType).toBe('bot');
    expect(capturedUpdate.$push.history.actorId).toBe('bot-1');
  });

  it('run（REQ-0280）：默认 audit 归因到执行 bot，不再落空 human', async () => {
    let capturedUpdate: any = null;
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending' }),
      findOneAndUpdateResult: item({ type: 'task', status: 'in-progress', executorId: 'bot-2' }),
      onUpdate: (update) => {
        capturedUpdate = update;
      },
    });
    await service.run('item-1', 'bot-2');
    expect(capturedUpdate.$push.history).toMatchObject({
      action: 'run',
      actorType: 'bot',
      actorId: 'bot-2',
      status: 'in-progress',
    });
  });

  it('assign：任务同状态换执行者成功并通知该 agent（REQ-014）', async () => {
    let captured: any = null;
    const target = item({ type: 'task', status: 'pending', executorId: 'bot-1', title: '实现登录' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending', title: '实现登录' }),
      findOneAndUpdateResult: target,
      onInnerMessageCreate: (doc) => {
        captured = doc;
      },
    });
    const assigned = await service.assign('item-1', 'bot-1', 'human-1');
    expect(assigned.executorId).toBe('bot-1');
    expect(captured).not.toBeNull();
    expect(captured.receiverAgentId).toBe('bot-1');
    expect(captured.eventType).toBe('task.assigned');
    expect(captured.source).toBe('work-queue');
  });

  it('assign（REQ-0272 预分配）：保持 pending、写 executorId，history action=assigned', async () => {
    let capturedUpdate: any = null;
    const target = item({ type: 'task', status: 'pending', executorId: 'bot-1', title: '实现登录' });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending', title: '实现登录' }),
      findOneAndUpdateResult: target,
      onUpdate: (update) => {
        capturedUpdate = update;
      },
    });
    const assigned = await service.assign('item-1', 'bot-1', 'assistant-1', {
      source: 'bot-mcp',
      actorType: 'bot',
      actorId: 'assistant-1',
    });
    expect(assigned.status).toBe('pending');
    expect(assigned.executorId).toBe('bot-1');
    expect(capturedUpdate.$set.status).toBe('pending');
    expect(capturedUpdate.$set.executorId).toBe('bot-1');
    expect(capturedUpdate.$push.history.action).toBe('assigned');
    expect(capturedUpdate.$push.history.status).toBe('pending');
    expect(capturedUpdate.$push.history.source).toBe('bot-mcp');
  });

  it('assign：需求指派不触发 inner-message（无执行 Bot）', async () => {
    let created = false;
    const target = item({ type: 'requirement', status: 'pending' });
    const service = buildService({
      findOneResult: item({ type: 'requirement', status: 'pending' }),
      findOneAndUpdateResult: target,
      onInnerMessageCreate: () => {
        created = true;
      },
    });
    await service.assign('item-1', 'bot-1', 'human-1');
    expect(created).toBe(false);
  });

  it('run：需求不能执行', async () => {
    const service = buildService({ findOneResult: item({ type: 'requirement' }) });
    await expect(service.run('item-1', 'bot-1')).rejects.toThrow(/Only task can be run/);
  });

  it('run：终态任务不能执行', async () => {
    const service = buildService({ findOneResult: item({ type: 'task', status: 'done' }) });
    await expect(service.run('item-1', 'bot-1')).rejects.toThrow(/cannot be run/);
  });

  it('update：更新标题/描述/项目/负责人', async () => {
    let capturedUpdate: any = null;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => item({ id: 'item-1', status: 'pending' }) }),
      find: () => chainableFind([]),
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: (_query: any, update: any) => ({
        exec: async () => {
          capturedUpdate = update;
          return item({ id: 'item-1', title: '新标题', description: '新描述', projectId: 'p2', assignee: 'emp-2' });
        },
      }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    const result = await service.update('item-1', {
      title: '新标题',
      description: '新描述',
      projectId: 'p2',
      assignee: 'emp-2',
    });
    expect(result.title).toBe('新标题');
    expect(capturedUpdate.$set.title).toBe('新标题');
    expect(capturedUpdate.$set.assignee).toBe('emp-2');
    expect(capturedUpdate.$set.projectId).toBe('p2');
  });

  it('update：in-progress 状态允许编辑（REQ-0277）', async () => {
    const service = buildService({
      findOneResult: item({ id: 'item-1', status: 'in-progress' }),
      findOneAndUpdateResult: item({ id: 'item-1', status: 'in-progress', title: '执行中改名' }),
    });
    await expect(service.update('item-1', { title: '执行中改名' })).resolves.toMatchObject({ title: '执行中改名' });
  });

  it.each(['bot-completed', 'awaiting-review', 'done', 'cancelled'])(
    'update：%s 状态禁止编辑（REQ-0277，409 Conflict）',
    async (status) => {
      let updated = false;
      const model: any = {
        create: async (doc: any) => doc,
        findOne: () => ({ exec: async () => item({ id: 'item-1', status }) }),
        find: () => chainableFind([]),
        countDocuments: () => ({ exec: async () => 0 }),
        findOneAndUpdate: () => ({
          exec: async () => {
            updated = true;
            return item({ id: 'item-1', status });
          },
        }),
        updateOne: () => ({ exec: async () => undefined }),
      };
      const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
      await expect(service.update('item-1', { title: '不应该改' })).rejects.toThrow(
        new RegExp(`Task in status '${status}' cannot be edited`),
      );
      expect(updated).toBe(false);
    },
  );

  it('update：空标题被拒', async () => {
    const service = buildService({ findOneResult: item({ id: 'item-1', status: 'pending' }) });
    await expect(service.update('item-1', { title: '   ' })).rejects.toThrow(/title is required/);
  });

  it('cancel：非终态 → cancelled（终态，保留历史）', async () => {
    const cancelled = item({ type: 'task', status: 'cancelled', executorId: null });
    const service = buildService({
      findOneResult: item({ type: 'task', status: 'pending', executorId: 'bot-1' }),
      findOneAndUpdateResult: cancelled,
    });
    const result = await service.cancel('item-1', 'human-1');
    expect(result.status).toBe('cancelled');
  });

  it('cancel：done 终态不能取消', async () => {
    const service = buildService({ findOneResult: item({ type: 'task', status: 'done' }) });
    await expect(service.cancel('item-1', 'human-1')).rejects.toThrow(/Invalid transition/);
  });

  it('list：默认排除 cancelled（软删除）', async () => {
    let capturedQuery: any = null;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => null }),
      find: (query: any) => {
        capturedQuery = query;
        return { sort: () => ({ skip: () => ({ limit: () => ({ exec: async () => [] }) }) }) };
      },
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    await service.list({});
    expect(capturedQuery.status).toEqual({ $ne: 'cancelled' });
  });

  it('list：unassigned=true 仅未分配任务（任务池）', async () => {
    let capturedQuery: any = null;
    const model: any = {
      create: async (doc: any) => doc,
      findOne: () => ({ exec: async () => null }),
      find: (query: any) => {
        capturedQuery = query;
        return { sort: () => ({ skip: () => ({ limit: () => ({ exec: async () => [] }) }) }) };
      },
      countDocuments: () => ({ exec: async () => 0 }),
      findOneAndUpdate: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    await service.list({ unassigned: true });
    expect(capturedQuery.type).toBe('task');
    expect(capturedQuery.assignee).toEqual({ $in: [null, ''] });
    expect(capturedQuery.executorId).toEqual({ $in: [null, ''] });
  });

  it('listTaskEvents：按 taskId 返回回传事件（时间升序）', async () => {
    const events = [
      { eventId: 'e1', sessionId: 's1', agentId: 'bot-1', type: 'tool.call', timestamp: '2026-11-16T10:00:00Z', payload: { toolId: 'x' } },
      { eventId: 'e2', sessionId: 's1', agentId: 'bot-1', type: 'tool.result', timestamp: '2026-11-16T10:00:01Z', payload: { ok: true } },
    ];
    const service = createWorkQueueService({} as any, buildEventModel(events), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
    const result = await service.listTaskEvents('task-1');
    expect(result.map((e) => e.type)).toEqual(['tool.call', 'tool.result']);
    expect(result[0].eventId).toBe('e1');
  });

  it('listTaskSessions：按 taskId + scenario=task-execution 查询并映射执行会话（REQ-0263）', async () => {
    let capturedQuery: any = null;
    let capturedSort: any = null;
    const sessionModel: any = {
      countDocuments: () => ({ exec: async () => 0 }),
      find: (query: any) => {
        capturedQuery = query;
        const chain: any = {
          sort: (sort: any) => {
            capturedSort = sort;
            return chain;
          },
          lean: () => chain,
          exec: async () => [
            {
              sessionId: 'sess-2',
              agentId: 'bot-1',
              status: 'active',
              createdAt: new Date('2026-12-24T10:00:00.000Z'),
              updatedAt: new Date('2026-12-24T11:00:00.000Z'),
            },
            { sessionId: 'sess-1', agentId: 'bot-2', status: 'completed' },
          ],
        };
        return chain;
      },
    };
    const service = new WorkQueueService(
      {} as any,
      buildEventModel(),
      { create: async () => undefined } as any,
      {} as any,
      mockInternalApiClient(),
      buildSeatClaimModel(),
      sessionModel,
      buildAgentModel(),
    );
    const result = await service.listTaskSessions('task-1');
    expect(capturedQuery).toEqual({ taskId: 'task-1', scenario: 'task-execution' });
    expect(capturedSort).toEqual({ createdAt: -1 });
    expect(result).toEqual([
      {
        sessionId: 'sess-2',
        agentId: 'bot-1',
        status: 'active',
        createdAt: '2026-12-24T10:00:00.000Z',
        updatedAt: '2026-12-24T11:00:00.000Z',
      },
      { sessionId: 'sess-1', agentId: 'bot-2', status: 'completed' },
    ]);
  });

  it('resolveSkillNames：批量解析 skill id → name，未命中回退 id', async () => {
    const skillModel: any = {
      find: () => {
        const chain: any = { exec: async () => [
          { id: 'sk-1', name: 'Skill One' },
          { id: 'sk-3', name: 'Skill Three' },
        ] };
        chain.select = () => chain;
        chain.lean = () => chain;
        return chain;
      },
    };
    const service = createWorkQueueService({} as any, buildEventModel(), {} as any, skillModel, mockInternalApiClient());
    const names = await service.resolveSkillNames(['sk-1', 'sk-2', 'sk-3', '']);
    expect(names.get('sk-1')).toBe('Skill One');
    expect(names.get('sk-2')).toBe('sk-2');
    expect(names.get('sk-3')).toBe('Skill Three');
    expect(names.has('')).toBe(false);
  });

  describe('run 硬约束校验（REQ-0260）', () => {
    const target = item({ type: 'task', status: 'in-progress', executorId: 'bot-1' });

    it('未认领 bot 被拒（Forbidden）且不更新任务', async () => {
      const service = buildService({
        findOneResult: item({ type: 'task', status: 'pending' }),
        findOneAndUpdateResult: target,
        claim: null,
      });
      await expect(service.run('item-1', 'bot-1')).rejects.toThrow(/not claimed/);
    });

    it('inactive bot 被拒', async () => {
      const service = buildService({
        findOneResult: item({ type: 'task', status: 'pending' }),
        findOneAndUpdateResult: target,
        agent: { id: 'bot-1', isActive: false },
      });
      await expect(service.run('item-1', 'bot-1')).rejects.toThrow(/not active/);
    });

    it('跨项目 bot 被拒；项目专属 bot 可执行同项目任务', async () => {
      const cross = buildService({
        findOneResult: item({ type: 'task', status: 'pending', projectId: 'proj-a' }),
        findOneAndUpdateResult: target,
        agent: { id: 'bot-1', isActive: true, projectId: 'proj-b' },
      });
      await expect(cross.run('item-1', 'bot-1')).rejects.toThrow(/cannot run task/);

      const same = buildService({
        findOneResult: item({ type: 'task', status: 'pending', projectId: 'proj-a' }),
        findOneAndUpdateResult: target,
        agent: { id: 'bot-1', isActive: true, projectId: 'proj-a' },
      });
      await expect(same.run('item-1', 'bot-1')).resolves.toMatchObject({ status: 'in-progress' });
    });

    it('全局 bot 可执行项目任务；项目专属 bot 不可执行全局任务', async () => {
      const globalBot = buildService({
        findOneResult: item({ type: 'task', status: 'pending', projectId: 'proj-a' }),
        findOneAndUpdateResult: target,
      });
      await expect(globalBot.run('item-1', 'bot-1')).resolves.toMatchObject({ status: 'in-progress' });

      const projectBot = buildService({
        findOneResult: item({ type: 'task', status: 'pending' }),
        findOneAndUpdateResult: target,
        agent: { id: 'bot-1', isActive: true, projectId: 'proj-a' },
      });
      await expect(projectBot.run('item-1', 'bot-1')).rejects.toThrow(/cannot run task/);
    });

    it('活跃任务会话达到 3 个时拒绝派发', async () => {
      const service = buildService({
        findOneResult: item({ type: 'task', status: 'pending' }),
        findOneAndUpdateResult: target,
        activeSessions: 3,
      });
      await expect(service.run('item-1', 'bot-1')).rejects.toThrow(/max 3/);
    });

    it('同 group 已有其它 in-progress 任务时拒绝（group 串行）', async () => {
      const service = buildService({
        findOneResult: item({ type: 'task', status: 'pending', groupSlug: 'group-1' }),
        findOneAndUpdateResult: target,
        countResult: 1,
      });
      await expect(service.run('item-1', 'bot-1')).rejects.toThrow(/serially/);
    });
  });

  describe('reprocess（REQ-0260 打回重做）', () => {
    it('bot-completed → in-progress 且保留原执行 bot，写入打回原因', async () => {
      let captured: any = null;
      const target = item({ type: 'task', status: 'in-progress', executorId: 'bot-1' });
      const model: any = {
        create: async (doc: any) => doc,
        findOne: () => ({ exec: async () => item({ type: 'task', status: 'bot-completed', executorId: 'bot-1' }) }),
        find: () => chainableFind([]),
        countDocuments: () => ({ exec: async () => 0 }),
        findOneAndUpdate: (_q: any, update: any) => ({
          exec: async () => {
            captured = update;
            return target;
          },
        }),
        updateOne: () => ({ exec: async () => undefined }),
      };
      const service = createWorkQueueService(model, buildEventModel(), { create: async () => undefined } as any, {} as any, mockInternalApiClient());
      const result = await service.reprocess('item-1', 'assistant-1', '未通过自测', {
        source: 'bot-mcp', actorType: 'bot', actorId: 'assistant-1',
      });
      expect(result.status).toBe('in-progress');
      expect(result.executorId).toBe('bot-1');
      expect(captured.$set).not.toHaveProperty('executorId');
      expect(captured.$set.status).toBe('in-progress');
      expect(captured.$push.history.action).toBe('continued');
      expect(captured.$push.history).not.toHaveProperty('from');
      expect(captured.$push.history).not.toHaveProperty('to');
      expect(captured.$push.history.status).toBe('in-progress');
      expect(captured.$push.history.note).toBe('未通过自测');
      expect(captured.$push.history.source).toBe('bot-mcp');
    });

    it('非 bot-completed 状态不能 reprocess', async () => {
      const service = buildService({ findOneResult: item({ type: 'task', status: 'in-progress', executorId: 'bot-1' }) });
      await expect(service.reprocess('item-1', 'assistant-1', '打回')).rejects.toThrow(/Only bot-completed/);
    });
  });
});
