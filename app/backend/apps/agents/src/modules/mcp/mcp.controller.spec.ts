import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { McpController } from './mcp.controller';

interface ControllerHarness {
  controller: McpController;
  agentApiKeyService: { resolveAgentByKey: jest.Mock };
  mcpService: { isActiveAgent: jest.Mock; initialize: jest.Mock; registerSseConnection: jest.Mock };
  connectorClientService: { resolveClientByKey: jest.Mock };
  seatClaimService: { resolveAgentIdByIdentifier: jest.Mock; listEmployeeBotIds: jest.Mock };
}

function makeController(): ControllerHarness {
  const agentApiKeyService = { resolveAgentByKey: jest.fn() };
  const mcpService = {
    isActiveAgent: jest.fn(),
    initialize: jest.fn().mockReturnValue({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'seagull', version: '1.0.0' } }),
    registerSseConnection: jest.fn(),
  };
  const connectorClientService = { resolveClientByKey: jest.fn() };
  const seatClaimService = { resolveAgentIdByIdentifier: jest.fn(), listEmployeeBotIds: jest.fn() };
  const controller = new McpController(
    agentApiKeyService as any,
    mcpService as any,
    connectorClientService as any,
    seatClaimService as any,
  );
  return { controller, agentApiKeyService, mcpService, connectorClientService, seatClaimService };
}

function req(headers: Record<string, string>): Request {
  return { headers } as unknown as Request;
}

describe('McpController relayed auth', () => {
  it('resolves a relayed bot via connector key + x-seagull-agent-bot-id', async () => {
    const c = makeController();
    c.connectorClientService.resolveClientByKey.mockResolvedValue({ employeeId: 'emp-a', clientId: 'client-a' });
    c.seatClaimService.resolveAgentIdByIdentifier.mockResolvedValue('agent-1');
    c.seatClaimService.listEmployeeBotIds.mockResolvedValue(['agent-1']);
    c.mcpService.isActiveAgent.mockResolvedValue(true);

    const auth = await (c.controller as any).resolveRelayedAuth(
      req({ authorization: 'Bearer sk-connector', 'x-seagull-relayed': 'true', 'x-seagull-agent-bot-id': 'bot-1' }),
      'sk-connector',
    );

    expect(auth).toEqual({ mode: 'relayed', agentId: 'agent-1', employeeId: 'emp-a', connectorClientId: 'client-a' });
  });

  it('rejects an invalid connector key', async () => {
    const c = makeController();
    c.connectorClientService.resolveClientByKey.mockResolvedValue(null);

    await expect((c.controller as any).resolveRelayedAuth(req({}), 'bad-key')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects when x-seagull-agent-bot-id is missing', async () => {
    const c = makeController();
    c.connectorClientService.resolveClientByKey.mockResolvedValue({ employeeId: 'emp-a', clientId: 'client-a' });

    await expect((c.controller as any).resolveRelayedAuth(req({}), 'sk-connector')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects when the employee does not own the bot', async () => {
    const c = makeController();
    c.connectorClientService.resolveClientByKey.mockResolvedValue({ employeeId: 'emp-a', clientId: 'client-a' });
    c.seatClaimService.resolveAgentIdByIdentifier.mockResolvedValue('agent-1');
    c.seatClaimService.listEmployeeBotIds.mockResolvedValue(['other-bot']);

    await expect(
      (c.controller as any).resolveRelayedAuth(req({ 'x-seagull-agent-bot-id': 'bot-1' }), 'sk-connector'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects when the resolved agent is inactive', async () => {
    const c = makeController();
    c.connectorClientService.resolveClientByKey.mockResolvedValue({ employeeId: 'emp-a', clientId: 'client-a' });
    c.seatClaimService.resolveAgentIdByIdentifier.mockResolvedValue('agent-1');
    c.seatClaimService.listEmployeeBotIds.mockResolvedValue(['agent-1']);
    c.mcpService.isActiveAgent.mockResolvedValue(false);

    await expect(
      (c.controller as any).resolveRelayedAuth(req({ 'x-seagull-agent-bot-id': 'bot-1' }), 'sk-connector'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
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

  it('inactive agent 返回 401', async () => {
    const c = makeController();
    c.agentApiKeyService.resolveAgentByKey.mockResolvedValue({ agentId: 'agent-1', keyId: 'k' });
    c.mcpService.isActiveAgent.mockResolvedValue(false);
    const response = res();

    await (c.controller as any).sse(req({ authorization: 'Bearer sk-agent-xxx' }), response);

    expect(response.status).toHaveBeenCalledWith(401);
    expect(c.mcpService.registerSseConnection).not.toHaveBeenCalled();
  });
});
