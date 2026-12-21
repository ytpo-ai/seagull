import { ProjectsService } from './projects.service';

describe('ProjectsService.reserveNumber (REQ-0255 task kind)', () => {
  const createService = (findOneAndUpdateResult: any) => {
    const projectModel = {
      findOneAndUpdate: jest.fn().mockResolvedValue(findOneAndUpdateResult),
    } as any;
    const service = new ProjectsService(projectModel, {} as any, {} as any, {} as any);
    return { service, projectModel };
  };

  it('kind=task 原子自增 taskSeq 并返回 slug + 原始序号', async () => {
    const { service } = createService({ slug: 'seagull', taskSeq: 1 });

    const result = await service.reserveNumber('proj-1', 'task');

    expect(result.kind).toBe('task');
    expect(result.startSeq).toBe(1);
    expect(result.endSeq).toBe(1);
    expect(result.numbers).toEqual(['1']);
    expect(result.slug).toBe('seagull');
  });

  it('kind=task 无 slug 时不返回 slug（调用方回退 projectId）', async () => {
    const { service } = createService({ taskSeq: 2 });

    const result = await service.reserveNumber('proj-1', 'task');

    expect(result.slug).toBeUndefined();
    expect(result.startSeq).toBe(2);
  });

  it('kind=plan 沿用 PLAN 前缀格式化、不返回 slug', async () => {
    const { service } = createService({ planSeq: 5 });

    const result = await service.reserveNumber('proj-1', 'plan');

    expect(result.numbers).toEqual(['PLAN-0005']);
    expect(result.slug).toBeUndefined();
  });
});

describe('ProjectsService.getAllProjects botCount', () => {
  const createService = (agentsImpl: jest.Mock) => {
    const projectModel = {
      find: jest.fn((filter?: { _id?: { $in?: string[] } }) => {
        if (filter?._id?.$in) {
          return {
            sort: () => ({
              exec: jest.fn().mockResolvedValue([
                { _id: 'p1', id: 'p1', name: 'P1', slug: 'p1', adminIds: [], memberIds: ['u1'], isActive: true },
                { _id: 'p2', id: 'p2', name: 'P2', slug: 'p2', adminIds: [], memberIds: [], isActive: true },
                { _id: 'p3', id: 'p3', name: 'P3', slug: 'p3', adminIds: [], memberIds: [], isActive: false },
              ]),
            }),
          };
        }
        return {
          select: () => ({
            exec: jest.fn().mockResolvedValue([
              { _id: { toString: () => 'p1' } },
              { _id: { toString: () => 'p2' } },
              { _id: { toString: () => 'p3' } },
            ]),
          }),
        };
      }),
    } as any;

    const agentClientService = {
      getAllAgents: agentsImpl,
    } as any;

    const service = new ProjectsService(projectModel, {} as any, {} as any, agentClientService);
    return { service, projectModel, agentClientService };
  };

  it('aggregates bots by projectId and returns 0 for projects without bots', async () => {
    const agentsImpl = jest.fn().mockResolvedValue([
      { id: 'a1', projectId: 'p1' },
      { id: 'a2', projectId: 'p1' },
      { id: 'a3', projectId: 'p2' },
      { id: 'a4' },
    ]);
    const { service, agentClientService } = createService(agentsImpl);

    const result = await service.getAllProjects(null);

    expect(agentClientService.getAllAgents).toHaveBeenCalledTimes(1);
    expect(result.map((p) => [p.id, p.botCount])).toEqual([
      ['p1', 2],
      ['p2', 1],
      ['p3', 0],
    ]);
  });

  it('falls back to botCount 0 without throwing when agents service fails', async () => {
    const agentsImpl = jest.fn().mockRejectedValue(new Error('agents unavailable'));
    const { service } = createService(agentsImpl);

    const result = await service.getAllProjects(null);

    expect(result.map((p) => [p.id, p.botCount])).toEqual([
      ['p1', 0],
      ['p2', 0],
      ['p3', 0],
    ]);
  });
});
