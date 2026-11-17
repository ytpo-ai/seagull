import { ForbiddenException } from '@nestjs/common';
import { ConnectorsInternalController } from './connectors-internal.controller';

describe('ConnectorsInternalController', () => {
  function buildController() {
    const seatClaimService: any = {
      claim: jest.fn(async (agentBotId: string, employeeId: string) => ({
        agentBotId,
        employeeId,
        claimedAt: new Date().toISOString(),
      })),
      release: jest.fn(),
      listByEmployee: jest.fn(),
      listAll: jest.fn(),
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
        lean: () => ({ exec: async () => ({ id: 'bot-1', roleId: 'role-1' }) }),
      }),
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
    };
    const agentRoleModel: any = {
      findOne: () => ({
        lean: () => ({ exec: async () => ({ id: 'role-1', code: 'fullstack-engineer' }) }),
      }),
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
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
});
