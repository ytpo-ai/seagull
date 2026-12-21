import { NumberToolHandler } from './number-tool-handler.service';

describe('NumberToolHandler', () => {
  function makeHandler(projectIdOfAgent: string | null) {
    const findOne = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(projectIdOfAgent ? { projectId: projectIdOfAgent } : null),
        }),
      }),
    });
    const agentModel = { findOne } as any;
    const reserveNumber = jest.fn().mockResolvedValue({
      projectId: projectIdOfAgent || 'explicit-proj',
      kind: 'plan',
      startSeq: 1,
      endSeq: 1,
      numbers: ['PLAN-0001'],
    });
    const internalApiClient = { reserveNumber } as any;
    const handler = new NumberToolHandler(internalApiClient, agentModel);
    return { handler, reserveNumber, findOne };
  }

  it('项目专属 bot 缺省 projectId 时用自身绑定项目 reserve', async () => {
    const { handler, reserveNumber } = makeHandler('proj-a');
    await handler.reserve({ kind: 'plan' }, 'agent-1');
    expect(reserveNumber).toHaveBeenCalledWith('proj-a', expect.objectContaining({ kind: 'plan' }));
  });

  it('项目专属 bot 显式 projectId 与绑定项目一致时通过', async () => {
    const { handler, reserveNumber } = makeHandler('proj-a');
    await handler.reserve({ kind: 'plan', projectId: 'proj-a' }, 'agent-1');
    expect(reserveNumber).toHaveBeenCalledWith('proj-a', expect.objectContaining({ kind: 'plan' }));
  });

  it('项目专属 bot 显式 projectId 与绑定项目不一致时拒绝', async () => {
    const { handler, reserveNumber } = makeHandler('proj-a');
    await expect(handler.reserve({ kind: 'plan', projectId: 'proj-b' }, 'agent-1')).rejects.toThrow(
      'projectId 与绑定项目不一致: proj-b != proj-a',
    );
    expect(reserveNumber).not.toHaveBeenCalled();
  });

  it('全局 bot 显式指定 projectId 时允许 reserve', async () => {
    const { handler, reserveNumber } = makeHandler(null);
    await handler.reserve({ kind: 'plan', projectId: 'explicit-proj' }, 'agent-global');
    expect(reserveNumber).toHaveBeenCalledWith('explicit-proj', expect.objectContaining({ kind: 'plan' }));
  });

  it('全局 bot 未指定 projectId 时拒绝', async () => {
    const { handler, reserveNumber } = makeHandler(null);
    await expect(handler.reserve({ kind: 'plan' }, 'agent-global')).rejects.toThrow(
      '全局 bot 未绑定项目，reserve 需显式指定 projectId',
    );
    expect(reserveNumber).not.toHaveBeenCalled();
  });

  it('非法 kind 直接拒绝', async () => {
    const { handler } = makeHandler('proj-a');
    await expect(handler.reserve({ kind: 'todo' }, 'agent-1')).rejects.toThrow(
      'number.reserve requires kind: plan | requirement',
    );
  });
});
