import { ConflictException, ForbiddenException } from '@nestjs/common';
import { SeatClaimService } from './seat-claim.service';

type Rec = { agentBotId: string; employeeId: string; claimedAt: string };

describe('SeatClaimService', () => {
  function buildModel() {
    const store = new Map<string, Rec>();
    const makeDoc = (rec: Rec) => ({
      ...rec,
      deleteOne: async () => {
        store.delete(rec.agentBotId);
      },
    });

    const findOneQuery = (rec: Rec | null) => ({
      exec: async () => (rec ? makeDoc(rec) : null),
      lean: () => ({ exec: async () => (rec ? { ...rec } : null) }),
    });

    const model: any = {
      findOne: ({ agentBotId }: { agentBotId: string }) => findOneQuery(store.get(agentBotId) ?? null),
      create: async (input: Rec) => {
        if (store.has(input.agentBotId)) {
          throw Object.assign(new Error('dup'), { code: 11000 });
        }
        store.set(input.agentBotId, input);
        return makeDoc(input);
      },
      findOneAndUpdate: (
        filter: { agentBotId: string; employeeId?: string },
        update: { $set: { employeeId: string; claimedAt: string } },
      ) => {
        const rec = store.get(filter.agentBotId);
        const match = rec && (!filter.employeeId || rec.employeeId === filter.employeeId);
        if (!match) {
          return { exec: async () => null };
        }
        const next: Rec = { ...rec!, employeeId: update.$set.employeeId, claimedAt: update.$set.claimedAt };
        store.set(filter.agentBotId, next);
        return { exec: async () => makeDoc(next) };
      },
      find: (filter: { employeeId?: string } = {}) => {
        const employeeId = filter?.employeeId;
        return {
          sort: () => ({
            lean: () => ({
              exec: async () =>
                [...store.values()].filter((rec) => !employeeId || rec.employeeId === employeeId),
            }),
          }),
        };
      },
    };
    return { model, store };
  }

  it('认领排他：同一员工重复认领幂等', async () => {
    const { model } = buildModel();
    const service = new SeatClaimService(model);
    const first = await service.claim('bot-1', 'emp-a');
    const second = await service.claim('bot-1', 'emp-a');
    expect(first.agentBotId).toBe('bot-1');
    expect(second.employeeId).toBe('emp-a');
  });

  it('认领排他：不同员工认领已占 bot 抛冲突', async () => {
    const { model } = buildModel();
    const service = new SeatClaimService(model);
    await service.claim('bot-1', 'emp-a');
    await expect(service.claim('bot-1', 'emp-b')).rejects.toBeInstanceOf(ConflictException);
  });

  it('并发认领竞争：唯一索引兜底后按排他仲裁', async () => {
    const { model, store } = buildModel();
    const service = new SeatClaimService(model);
    // 模拟并发：第一次 findOne 空，但 create 前另一请求已写入 emp-b
    model.create = async (input: Rec) => {
      store.set(input.agentBotId, { ...input, employeeId: 'emp-b' });
      throw Object.assign(new Error('dup'), { code: 11000 });
    };
    await expect(service.claim('bot-1', 'emp-a')).rejects.toBeInstanceOf(ConflictException);
  });

  it('释放：仅认领员工可释放，他人释放抛 403', async () => {
    const { model } = buildModel();
    const service = new SeatClaimService(model);
    await service.claim('bot-1', 'emp-a');
    await expect(service.release('bot-1', 'emp-b')).rejects.toBeInstanceOf(ForbiddenException);
    await service.release('bot-1', 'emp-a');
    expect(await service.findByBot('bot-1')).toBeNull();
  });

  it('交接：from 员工把认领交给 to 员工，from 不符抛冲突', async () => {
    const { model } = buildModel();
    const service = new SeatClaimService(model);
    await service.claim('bot-1', 'emp-a');
    await expect(service.handoff('bot-1', 'emp-x', 'emp-b')).rejects.toBeInstanceOf(ConflictException);
    const handed = await service.handoff('bot-1', 'emp-a', 'emp-b');
    expect(handed.employeeId).toBe('emp-b');
  });

  it('resolveEmployeeByBot / assertClaimedBy：任务路由与认领校验', async () => {
    const { model } = buildModel();
    const service = new SeatClaimService(model);
    await service.claim('bot-1', 'emp-a');
    expect(await service.resolveEmployeeByBot('bot-1')).toBe('emp-a');
    await expect(service.assertClaimedBy('bot-1', 'emp-a')).resolves.toBeUndefined();
    await expect(service.assertClaimedBy('bot-1', 'emp-b')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.assertClaimedBy('bot-missing', 'emp-a')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('listByEmployee：返回员工认领的 bot 列表', async () => {
    const { model } = buildModel();
    const service = new SeatClaimService(model);
    await service.claim('bot-1', 'emp-a');
    await service.claim('bot-2', 'emp-a');
    await service.claim('bot-3', 'emp-b');
    const claims = await service.listByEmployee('emp-a');
    expect(claims.map((c) => c.agentBotId).sort()).toEqual(['bot-1', 'bot-2']);
  });

  it('listAll：返回全部认领关系（UI 占用状态）', async () => {
    const { model } = buildModel();
    const service = new SeatClaimService(model);
    await service.claim('bot-1', 'emp-a');
    await service.claim('bot-2', 'emp-b');
    const claims = await service.listAll();
    expect(claims.map((c) => c.agentBotId).sort()).toEqual(['bot-1', 'bot-2']);
  });
});
