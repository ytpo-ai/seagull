import { ConnectorGatewayController } from './connector-gateway.controller';

describe('ConnectorGatewayController.toolStatus', () => {
  function buildController(overrides: { resolveClientByKey?: any; reportToolStatus?: any } = {}) {
    const connectorClientService: any = {
      resolveClientByKey:
        overrides.resolveClientByKey ?? jest.fn(async () => ({ clientId: 'client-1', employeeId: 'emp-a' })),
      reportToolStatus: overrides.reportToolStatus ?? jest.fn(async () => undefined),
    };
    const connectorGatewayService: any = {};
    const controller = new ConnectorGatewayController(connectorGatewayService, connectorClientService);
    return { controller, connectorClientService };
  }

  const makeReq = (authorization?: string): any => ({
    headers: authorization === undefined ? {} : { authorization },
  });

  it('无 bearer key 返回 ok:false 且不上报', async () => {
    const { controller, connectorClientService } = buildController();
    const result = await controller.toolStatus(makeReq(), { tools: [] });
    expect(result).toEqual({ ok: false });
    expect(connectorClientService.resolveClientByKey).not.toHaveBeenCalled();
    expect(connectorClientService.reportToolStatus).not.toHaveBeenCalled();
  });

  it('无效 key 返回 ok:false', async () => {
    const { controller, connectorClientService } = buildController({
      resolveClientByKey: jest.fn(async () => null),
    });
    const result = await controller.toolStatus(makeReq('Bearer sk-connector-bogus'), { tools: [] });
    expect(result).toEqual({ ok: false });
    expect(connectorClientService.reportToolStatus).not.toHaveBeenCalled();
  });

  it('有效 key 解析身份后按 clientId 上报并返回 ok:true', async () => {
    const reportToolStatus = jest.fn(async () => undefined);
    const { controller, connectorClientService } = buildController({ reportToolStatus });
    const tools = [{ id: 'codex', running: true, lastCheckedAt: '2026-11-25T00:00:00.000Z' }];
    const result = await controller.toolStatus(makeReq('Bearer sk-connector-x'), { tools });
    expect(result).toEqual({ ok: true });
    expect(connectorClientService.reportToolStatus).toHaveBeenCalledWith('client-1', 'emp-a', tools);
  });

  it('body 无 tools 时上报空数组', async () => {
    const reportToolStatus = jest.fn(async () => undefined);
    const { controller } = buildController({ reportToolStatus });
    await controller.toolStatus(makeReq('Bearer sk-connector-x'), {});
    expect(reportToolStatus).toHaveBeenCalledWith('client-1', 'emp-a', []);
  });
});
