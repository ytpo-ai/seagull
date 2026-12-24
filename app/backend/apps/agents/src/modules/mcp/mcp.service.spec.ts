import { EventEmitter } from 'events';
import { McpService } from './mcp.service';

/** 构造一个最小可用的 mongoose-like model mock（findOne / find 链式）。 */
function chainableModel(resolve: unknown) {
  const exec = jest.fn().mockResolvedValue(resolve);
  const lean = jest.fn().mockReturnValue({ exec });
  const select = jest.fn().mockReturnValue({ lean });
  return {
    findOne: jest.fn().mockReturnValue({ select, lean, exec }),
    find: jest.fn().mockReturnValue({ select, lean, exec }),
  };
}

describe('McpService', () => {
  it('initialize 回显支持的协议版本，未知版本回退 2024-11-05', () => {
    const service = new McpService({} as any, {} as any, {} as any, {} as any, {} as any);
    expect(service.initialize({ protocolVersion: '2025-06-18' }).protocolVersion).toBe('2025-06-18');
    expect(service.initialize({ protocolVersion: 'unknown' }).protocolVersion).toBe('2024-11-05');
    expect(service.initialize().protocolVersion).toBe('2024-11-05');
  });

  it('listTools（bot key）合并 agent.tools 与 builtinForAllBots 并委托投影', async () => {
    const agentModel = chainableModel({ id: 'agent-1', tools: ['t1'], isActive: true });
    const registry = {
      getBuiltinForAllBotsToolIds: jest.fn().mockResolvedValue(['builtin.work.checkin.create']),
      getToolsByIds: jest.fn().mockResolvedValue([
        { canonicalId: 't1', description: 'd1', inputSchema: { type: 'object' } },
      ]),
      toMcpTool: jest.fn().mockImplementation((t: any) => ({
        name: t.canonicalId,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    };
    const service = new McpService(agentModel as any, registry as any, {} as any, {} as any, {} as any);

    const result = await service.listTools({ mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' });

    const ids = registry.getToolsByIds.mock.calls[0][0];
    expect(ids).toContain('t1');
    // builtinForAllBots 已并入
    expect(ids).toContain('builtin.work.checkin.create');
    expect(ids.length).toBeGreaterThan(1);
    expect(result.tools).toHaveLength(1);
    expect(result.tools[0].name).toBe('t1');
  });

  it('listTools（bot key）inactive agent 抛错', async () => {
    const agentModel = chainableModel({ id: 'agent-1', tools: [], isActive: false });
    const registry = { getBuiltinForAllBotsToolIds: jest.fn().mockResolvedValue([]) };
    const service = new McpService(agentModel as any, registry as any, {} as any, {} as any, {} as any);
    await expect(
      service.listTools({ mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' }),
    ).rejects.toThrow('Agent not found or inactive');
  });

  it('callTool（bot key）委托 executeTool 并返回成功 content', async () => {
    const execution = {
      toObject: () => ({ result: { success: true, traceId: 't', data: { ok: 1 } } }),
    };
    const executionService = { executeTool: jest.fn().mockResolvedValue(execution) };
    const service = new McpService({} as any, {} as any, executionService as any, {} as any, {} as any);

    const result = await service.callTool(
      { mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' },
      'builtin.x',
      { a: 1 },
    );

    expect(executionService.executeTool).toHaveBeenCalledWith(
      'builtin.x',
      'agent-1',
      { a: 1 },
      undefined,
      { auth: { mode: 'agent-api-key', keyId: 'k' } },
    );
    expect(result.isError).toBe(false);
    expect(result.content[0].text).toContain('"success":true');
  });

  it('callTool 工具级失败映射为 isError: true', async () => {
    const executionService = {
      executeTool: jest.fn().mockRejectedValue(new Error('Tool not assigned: x')),
    };
    const service = new McpService({} as any, {} as any, executionService as any, {} as any, {} as any);

    const result = await service.callTool(
      { mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' },
      'builtin.x',
      {},
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Tool not assigned: x');
  });

  it('callTool（relayed）剥离 botSessionAuth 并传 relayed 鉴权上下文', async () => {
    const executionService = { executeTool: jest.fn().mockResolvedValue({ toObject: () => ({ ok: 1 }) }) };
    const service = new McpService({} as any, {} as any, executionService as any, {} as any, {} as any);

    await service.callTool(
      { mode: 'relayed', agentId: 'agent-1', employeeId: 'emp-a', connectorClientId: 'client-a' },
      'builtin.x',
      { botSessionAuth: '[SEAGULL-BOT-AUTH v1 project= bot=B0005 ts=1 sig=abc]', name: 'demo' },
    );

    expect(executionService.executeTool).toHaveBeenCalledWith(
      'builtin.x',
      'agent-1',
      { name: 'demo' },
      undefined,
      { auth: { mode: 'relayed', employeeId: 'emp-a', connectorClientId: 'client-a' } },
    );
  });

  it('callTool（agent-api-key）同样剥离 botSessionAuth', async () => {
    const executionService = { executeTool: jest.fn().mockResolvedValue({ toObject: () => ({ ok: 1 }) }) };
    const service = new McpService({} as any, {} as any, executionService as any, {} as any, {} as any);

    await service.callTool(
      { mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' },
      'builtin.x',
      { botSessionAuth: 'token', a: 1 },
    );

    expect(executionService.executeTool).toHaveBeenCalledWith(
      'builtin.x',
      'agent-1',
      { a: 1 },
      undefined,
      { auth: { mode: 'agent-api-key', keyId: 'k' } },
    );
  });

});

describe('McpService SSE（REQ-0253）', () => {
  /** 构造一个可写的 SSE `Response` mock，`emitClose()` 模拟连接关闭。 */
  function mockResponse() {
    const listeners: Record<string, () => void> = {};
    const res = {
      writableEnded: false,
      destroyed: false,
      writeHead: jest.fn(),
      flushHeaders: jest.fn(),
      write: jest.fn(),
      end: jest.fn(),
      on: jest.fn((event: string, cb: () => void) => {
        listeners[event] = cb;
      }),
    };
    return { res: res as any, listeners };
  }

  /** 构造含 `toolsChanged` 的最小工具注册服务 mock。 */
  function registryMock() {
    return {
      toolsChanged: new EventEmitter(),
      getBuiltinForAllBotsToolIds: jest.fn().mockResolvedValue([]),
      getToolsByIds: jest.fn().mockResolvedValue([]),
      toMcpTool: jest.fn(),
    };
  }

  afterEach(() => {
    jest.useRealTimers();
  });

  it('registerSseConnection 写 SSE 头、立即广播 list_changed，close 时移除连接', () => {
    jest.useFakeTimers();
    const service = new McpService({} as any, {} as any, {} as any, {} as any, {} as any);
    const { res, listeners } = mockResponse();

    service.registerSseConnection({ mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' }, res);

    expect(res.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      }),
    );
    expect(res.flushHeaders).toHaveBeenCalled();
    expect(res.write).toHaveBeenCalledWith('event: notifications/tools/list_changed\ndata: {}\n\n');

    // 连接在表内：全局广播会再写一帧。
    service.notifyToolsChanged();
    expect(res.write).toHaveBeenCalledTimes(2);

    // close 后从表移除，不再广播。
    listeners.close();
    service.notifyToolsChanged();
    expect(res.write).toHaveBeenCalledTimes(2);
  });

  it('notifyToolsChanged(agentId) 仅广播指定 agent 的连接', () => {
    jest.useFakeTimers();
    const service = new McpService({} as any, {} as any, {} as any, {} as any, {} as any);
    const a = mockResponse();
    const b = mockResponse();

    service.registerSseConnection({ mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' }, a.res);
    service.registerSseConnection({ mode: 'agent-api-key', agentId: 'agent-2', keyId: 'k' }, b.res);

    // 各连接建立时已各自写一帧。
    expect(a.res.write).toHaveBeenCalledTimes(1);
    expect(b.res.write).toHaveBeenCalledTimes(1);

    service.notifyToolsChanged('agent-1');
    expect(a.res.write).toHaveBeenCalledTimes(2);
    expect(b.res.write).toHaveBeenCalledTimes(1);

    a.listeners.close();
    b.listeners.close();
  });

  it('工具 CRUD 触发 toolsChanged 时广播 list_changed', () => {
    jest.useFakeTimers();
    const registry = registryMock();
    const service = new McpService({} as any, registry as any, {} as any, {} as any, {} as any);
    service.onModuleInit();
    const { res, listeners } = mockResponse();

    service.registerSseConnection({ mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' }, res);
    expect(res.write).toHaveBeenCalledTimes(1);

    registry.toolsChanged.emit('changed');
    expect(res.write).toHaveBeenCalledTimes(2);

    listeners.close();
    service.onModuleDestroy();
  });

  it('主动 poll 指纹变化时广播 list_changed', async () => {
    jest.useFakeTimers();
    const registry = registryMock();
    registry.getBuiltinForAllBotsToolIds.mockResolvedValue(['t1']);
    registry.getToolsByIds.mockResolvedValue([
      { canonicalId: 't1', description: 'd', inputSchema: { type: 'object' } },
    ]);
    registry.toMcpTool.mockImplementation((t: any) => ({
      name: t.canonicalId,
      description: t.description,
      inputSchema: { type: 'object' },
    }));
    const service = new McpService({} as any, registry as any, {} as any, {} as any, {} as any);
    const { res, listeners } = mockResponse();

    service.registerSseConnection({ mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' }, res);
    expect(res.write).toHaveBeenCalledTimes(1);

    // 首次 poll 建立基线：不广播。
    await (service as any).pollFingerprint();
    expect(res.write).toHaveBeenCalledTimes(1);

    // 投影变化 → 指纹变化 → 广播一帧。
    registry.toMcpTool.mockImplementation((t: any) => ({
      name: t.canonicalId,
      description: t.description,
      inputSchema: { type: 'object', properties: { botSessionAuth: { type: 'string' } } },
    }));
    await (service as any).pollFingerprint();
    expect(res.write).toHaveBeenCalledTimes(2);

    // 无变化 → 不广播。
    await (service as any).pollFingerprint();
    expect(res.write).toHaveBeenCalledTimes(2);

    listeners.close();
  });

  describe('resolveConnectorBotAuth（PLAN-0308 connector 直连）', () => {
    function makeService(overrides: {
      identity?: { employeeId: string; clientId: string } | null;
      agentId?: string | null;
      ownedBotIds?: string[];
      isActive?: boolean;
    } = {}) {
      const identity = 'identity' in overrides ? overrides.identity : { employeeId: 'emp-a', clientId: 'client-a' };
      const connectorClientService = {
        resolveClientByKey: jest.fn().mockResolvedValue(identity),
      };
      const seatClaimService = {
        resolveAgentIdByIdentifier: jest.fn().mockResolvedValue(overrides.agentId ?? 'agent-1'),
        listEmployeeBotIds: jest.fn().mockResolvedValue(overrides.ownedBotIds ?? ['agent-1']),
      };
      const agentModel = chainableModel({ id: 'agent-1', tools: [], isActive: overrides.isActive ?? true });
      const service = new McpService(agentModel as any, {} as any, {} as any, connectorClientService as any, seatClaimService as any);
      return { service, connectorClientService, seatClaimService };
    }

    it('connector key + agentBotId 定位 bot，返回 connector-bot 上下文', async () => {
      const { service } = makeService();
      const auth = await service.resolveConnectorBotAuth('sk-connector', 'bot-1', 'connector-bot');
      expect(auth).toEqual({
        mode: 'connector-bot',
        agentId: 'agent-1',
        employeeId: 'emp-a',
        connectorClientId: 'client-a',
      });
    });

    it('relayed 模式复用同一解析并返回 relayed 上下文', async () => {
      const { service } = makeService();
      const auth = await service.resolveConnectorBotAuth('sk-connector', 'bot-1', 'relayed');
      expect(auth.mode).toBe('relayed');
    });

    it('无效 connector key 抛 401', async () => {
      const { service } = makeService({ identity: null });
      await expect(service.resolveConnectorBotAuth('bad-key', 'bot-1', 'connector-bot')).rejects.toThrow('Invalid connector key');
    });

    it('越权（员工不拥有该 bot）抛 403', async () => {
      const { service } = makeService({ agentId: 'agent-1', ownedBotIds: ['other'] });
      await expect(service.resolveConnectorBotAuth('sk-connector', 'bot-1', 'connector-bot')).rejects.toThrow('does not own bot');
    });

    it('inactive agent 抛 401', async () => {
      const { service } = makeService({ isActive: false });
      await expect(service.resolveConnectorBotAuth('sk-connector', 'bot-1', 'connector-bot')).rejects.toThrow('not found or inactive');
    });
  });
});
