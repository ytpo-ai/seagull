import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { McpBotController } from './mcp-bot.controller';
import { McpController } from './mcp.controller';

interface ControllerHarness {
  controller: McpController;
  agentApiKeyService: { resolveAgentByKey: jest.Mock };
  mcpService: {
    isActiveAgent: jest.Mock;
    initialize: jest.Mock;
    registerSseConnection: jest.Mock;
    dispatch: jest.Mock;
    resolveConnectorBotAuth: jest.Mock;
  };
}

function makeMcpService() {
  return {
    isActiveAgent: jest.fn(),
    initialize: jest.fn().mockReturnValue({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'seagull', version: '1.0.0' } }),
    registerSseConnection: jest.fn(),
    dispatch: jest.fn(),
    resolveConnectorBotAuth: jest.fn(),
  };
}

function makeController(): ControllerHarness {
  const agentApiKeyService = { resolveAgentByKey: jest.fn() };
  const mcpService = makeMcpService();
  const controller = new McpController(agentApiKeyService as any, mcpService as any);
  return { controller, agentApiKeyService, mcpService };
}

function req(headers: Record<string, string>): Request {
  return { headers } as unknown as Request;
}

describe('McpController resolveAuth', () => {
  it('relayed：connector key + x-seagull-agent-bot-id 委托 resolveConnectorBotAuth(mode=relayed)', async () => {
    const c = makeController();
    c.mcpService.resolveConnectorBotAuth.mockResolvedValue({
      mode: 'relayed',
      agentId: 'agent-1',
      employeeId: 'emp-a',
      connectorClientId: 'client-a',
    });

    const auth = await (c.controller as any).resolveAuth(
      req({ authorization: 'Bearer sk-connector', 'x-seagull-relayed': 'true', 'x-seagull-agent-bot-id': 'bot-1' }),
    );

    expect(c.mcpService.resolveConnectorBotAuth).toHaveBeenCalledWith('sk-connector', 'bot-1', 'relayed');
    expect(auth).toEqual({ mode: 'relayed', agentId: 'agent-1', employeeId: 'emp-a', connectorClientId: 'client-a' });
  });

  it('agent-api-key：sk-agent-* 解析 bot 并校验 active', async () => {
    const c = makeController();
    c.agentApiKeyService.resolveAgentByKey.mockResolvedValue({ agentId: 'agent-1', keyId: 'k' });
    c.mcpService.isActiveAgent.mockResolvedValue(true);

    const auth = await (c.controller as any).resolveAuth(req({ authorization: 'Bearer sk-agent-xxx' }));

    expect(auth).toEqual({ mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' });
  });

  it('无鉴权 token 返回 401', async () => {
    const c = makeController();

    await expect((c.controller as any).resolveAuth(req({}))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('relayed 的 connector key 无效时透传 resolveConnectorBotAuth 的异常', async () => {
    const c = makeController();
    c.mcpService.resolveConnectorBotAuth.mockRejectedValue(new ForbiddenException('does not own bot'));

    await expect(
      (c.controller as any).resolveAuth(
        req({ authorization: 'Bearer sk-connector', 'x-seagull-relayed': 'true', 'x-seagull-agent-bot-id': 'bot-1' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('McpController GET SSE（REQ-0253）', () => {
  function res() {
    return { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;
  }

  it('鉴权通过后注册 SSE 连接', async () => {
    const c = makeController();
    c.agentApiKeyService.resolveAgentByKey.mockResolvedValue({ agentId: 'agent-1', keyId: 'k' });
    c.mcpService.isActiveAgent.mockResolvedValue(true);
    const response = res();

    await (c.controller as any).sse(req({ authorization: 'Bearer sk-agent-xxx' }), response);

    expect(c.mcpService.registerSseConnection).toHaveBeenCalledWith(
      { mode: 'agent-api-key', agentId: 'agent-1', keyId: 'k' },
      response,
    );
  });

  it('无效 bearer token 返回 401', async () => {
    const c = makeController();
    const response = res();

    await (c.controller as any).sse(req({}), response);

    expect(response.status).toHaveBeenCalledWith(401);
    expect(c.mcpService.registerSseConnection).not.toHaveBeenCalled();
  });
});

describe('McpBotController connector-bot 直连（PLAN-0308）', () => {
  function res() {
    return { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;
  }

  it('POST :agentBotId/mcp：connector key + URL agentBotId 委托 resolveConnectorBotAuth(mode=connector-bot) 并 dispatch', async () => {
    const mcpService = makeMcpService();
    mcpService.resolveConnectorBotAuth.mockResolvedValue({
      mode: 'connector-bot',
      agentId: 'agent-1',
      employeeId: 'emp-a',
      connectorClientId: 'client-a',
    });
    mcpService.dispatch.mockResolvedValue({ jsonrpc: '2.0', id: '1', result: { tools: [] } });
    const controller = new McpBotController(mcpService as any);
    const response = res();

    await (controller as any).handle(
      req({ authorization: 'Bearer sk-connector' }),
      response,
      'bot-1',
      { jsonrpc: '2.0', id: '1', method: 'tools/list', params: {} },
    );

    expect(mcpService.resolveConnectorBotAuth).toHaveBeenCalledWith('sk-connector', 'bot-1', 'connector-bot');
    expect(mcpService.dispatch).toHaveBeenCalledWith(
      { mode: 'connector-bot', agentId: 'agent-1', employeeId: 'emp-a', connectorClientId: 'client-a' },
      'tools/list',
      {},
      '1',
    );
    expect(response.json).toHaveBeenCalledWith({ jsonrpc: '2.0', id: '1', result: { tools: [] } });
  });

  it('GET :agentBotId/mcp：connector-bot 鉴权后注册 SSE 连接', async () => {
    const mcpService = makeMcpService();
    mcpService.resolveConnectorBotAuth.mockResolvedValue({
      mode: 'connector-bot',
      agentId: 'agent-1',
      employeeId: 'emp-a',
      connectorClientId: 'client-a',
    });
    const controller = new McpBotController(mcpService as any);
    const response = res();

    await (controller as any).sse(req({ authorization: 'Bearer sk-connector' }), response, 'bot-1');

    expect(mcpService.resolveConnectorBotAuth).toHaveBeenCalledWith('sk-connector', 'bot-1', 'connector-bot');
    expect(mcpService.registerSseConnection).toHaveBeenCalledWith(
      { mode: 'connector-bot', agentId: 'agent-1', employeeId: 'emp-a', connectorClientId: 'client-a' },
      response,
    );
  });

  it('越权（Forbidden）返回 403', async () => {
    const mcpService = makeMcpService();
    mcpService.resolveConnectorBotAuth.mockRejectedValue(new ForbiddenException('does not own bot'));
    const controller = new McpBotController(mcpService as any);
    const response = res();

    await (controller as any).handle(
      req({ authorization: 'Bearer sk-connector' }),
      response,
      'bot-1',
      { jsonrpc: '2.0', id: '1', method: 'tools/list', params: {} },
    );

    expect(response.status).toHaveBeenCalledWith(403);
  });
});
