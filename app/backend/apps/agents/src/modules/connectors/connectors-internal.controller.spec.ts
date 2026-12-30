import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConnectorsInternalController } from './connectors-internal.controller';

describe('ConnectorsInternalController', () => {
  function buildController(options: { agent?: any; agents?: any[]; roles?: any[] } = {}) {
    const agent = options.agent ?? { id: 'bot-1', roleId: 'role-1' };
    const agents = options.agents ?? [];
    const roles = options.roles ?? [];
    const seatClaimService: any = {
      claim: jest.fn(async (agentBotId: string, employeeId: string) => ({
        agentBotId,
        employeeId,
        claimedAt: new Date().toISOString(),
      })),
      handoff: jest.fn(async (agentBotId: string, fromEmployeeId: string, toEmployeeId: string) => ({
        agentBotId,
        employeeId: toEmployeeId,
        claimedAt: new Date().toISOString(),
        boundBy: 'claim',
        canUnbind: true,
        unbindBlockers: [],
      })),
      release: jest.fn(),
      listByEmployee: jest.fn(),
      listAll: jest.fn(async () => []),
    };
    const connectorClientService: any = {
      register: jest.fn(),
      listByEmployee: jest.fn(),
      revoke: jest.fn(),
      listAll: jest.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20 })),
      getDetail: jest.fn(async (clientId: string) => ({ clientId, employeeId: 'emp-a' })),
    };
    const agentModel: any = {
      findOne: () => ({
        lean: () => ({ exec: async () => agent }),
      }),
      find: () => ({ lean: () => ({ exec: async () => agents }) }),
    };
    const agentRoleModel: any = {
      findOne: () => ({
        lean: () => ({ exec: async () => ({ id: 'role-1', code: 'fullstack-engineer' }) }),
      }),
      find: () => ({ lean: () => ({ exec: async () => roles }) }),
    };
    const controller = new ConnectorsInternalController(
      connectorClientService,
      seatClaimService,
      agentModel,
      agentRoleModel,
    );
    return { controller, seatClaimService, connectorClientService };
  }

  const makeReq = (employeeId: string, role?: string): any => ({
    userContext: { employeeId, role },
  });

  it('普通成员为自己认领：不传 employeeId 即认领给自己', async () => {
    const { controller, seatClaimService } = buildController();
    const result = await controller.claim({ agentBotId: 'bot-1' }, makeReq('emp-a', 'junior'));
    expect(seatClaimService.claim).toHaveBeenCalledWith('bot-1', 'emp-a');
    expect(result.employeeId).toBe('emp-a');
  });

  it('管理员可为他人分配：employeeId 与请求者不同', async () => {
    const { controller, seatClaimService } = buildController();
    await controller.claim({ agentBotId: 'bot-1', employeeId: 'emp-b' }, makeReq('emp-a', 'founder'));
    expect(seatClaimService.claim).toHaveBeenCalledWith('bot-1', 'emp-b');
  });

  it('普通成员为他人分配抛 403', async () => {
    const { controller } = buildController();
    await expect(
      controller.claim({ agentBotId: 'bot-1', employeeId: 'emp-b' }, makeReq('emp-a', 'junior')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('listAllClients：所有成员可见全部 Rock', async () => {
    const { controller, connectorClientService } = buildController();
    await controller.listAllClients({});
    expect(connectorClientService.listAll).toHaveBeenCalledWith({});
  });

  it('getClient：返回 Rock 详情', async () => {
    const { controller, connectorClientService } = buildController();
    const result = await controller.getClient('c1');
    expect(result.employeeId).toBe('emp-a');
  });

  it('handoff：当前员工交接 bot 给其他成员', async () => {
    const { controller, seatClaimService } = buildController();
    const result = await controller.handoff('bot-1', { toEmployeeId: 'emp-b' }, makeReq('emp-a', 'junior'));
    expect(seatClaimService.handoff).toHaveBeenCalledWith('bot-1', 'emp-a', 'emp-b');
    expect(result.employeeId).toBe('emp-b');
  });

  it('handoff：缺少 toEmployeeId 抛 400', async () => {
    const { controller } = buildController();
    await expect(
      controller.handoff('bot-1', {}, makeReq('emp-a', 'junior')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('handoff：管理员可指定 fromEmployeeId 代他人交接；普通成员拒绝', async () => {
    const { controller, seatClaimService } = buildController();
    await controller.handoff(
      'bot-1',
      { toEmployeeId: 'emp-c', fromEmployeeId: 'emp-b' },
      makeReq('emp-a', 'founder'),
    );
    expect(seatClaimService.handoff).toHaveBeenCalledWith('bot-1', 'emp-b', 'emp-c');

    await expect(
      controller.handoff(
        'bot-1',
        { toEmployeeId: 'emp-c', fromEmployeeId: 'emp-b' },
        makeReq('emp-a', 'junior'),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('认领门槛：claimable=false 的 bot 拒绝认领（REQ-0279）', async () => {
    const { controller, seatClaimService } = buildController({
      agent: { id: 'bot-1', roleId: 'role-1', claimable: false },
    });
    await expect(
      controller.claim({ agentBotId: 'bot-1' }, makeReq('emp-a', 'junior')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(seatClaimService.claim).not.toHaveBeenCalled();
  });

  it('claims/all：claimableAgentIds 排除 claimable=false 的 bot（REQ-0279）', async () => {
    const { controller, seatClaimService } = buildController({
      agents: [
        { id: 'bot-1', roleId: 'role-1', claimable: true },
        { id: 'bot-2', roleId: 'role-1', claimable: false },
      ],
      roles: [{ id: 'role-1', code: 'fullstack-engineer' }],
    });
    seatClaimService.listAll.mockResolvedValue([
      {
        agentBotId: 'bot-1',
        employeeId: 'emp-a',
        claimedAt: '2026-12-30T00:00:00.000Z',
        boundBy: 'claim',
        canUnbind: true,
        unbindBlockers: [],
      },
    ]);
    const result = await controller.listAllClaims();
    expect(result.claimableAgentIds).toEqual(['bot-1']);
    expect(result.claims[0]).toMatchObject({ boundBy: 'claim', canUnbind: true, unbindBlockers: [] });
  });
});
