import { UnauthorizedException } from '@nestjs/common';
import { AgentToolAuthGuard } from './agent-tool-auth.guard';

function contextFor(req: any): any {
  return { switchToHttp: () => ({ getRequest: () => req }) };
}

describe('AgentToolAuthGuard', () => {
  const createGuard = () => {
    const agentApiKeyService = {
      resolveAgentByKey: jest.fn(),
    };
    return {
      guard: new AgentToolAuthGuard(agentApiKeyService as any),
      agentApiKeyService,
    };
  };

  it('只接受 bot key，并注入 agent/kid 上下文', async () => {
    const { guard, agentApiKeyService } = createGuard();
    agentApiKeyService.resolveAgentByKey.mockResolvedValue({ agentId: 'agent-1', keyId: 'key-1' });
    const req: any = { headers: { authorization: 'Bearer sk-agent-abc' } };

    await expect(guard.canActivate(contextFor(req))).resolves.toBe(true);
    expect(req.agentToolAuth).toEqual({ mode: 'agent-api-key', agentId: 'agent-1', keyId: 'key-1' });
  });

  it('拒绝 project key（即使带 x-project-api-key-context）', async () => {
    const { guard, agentApiKeyService } = createGuard();
    const req: any = {
      headers: { authorization: 'Bearer sk-proj-abc' },
      projectApiKeyContext: { authMode: 'project-api-key', projectId: 'p1', keyId: 'k1' },
    };

    await expect(guard.canActivate(contextFor(req))).rejects.toThrow(UnauthorizedException);
    expect(agentApiKeyService.resolveAgentByKey).not.toHaveBeenCalled();
    expect(req.agentToolAuth).toBeUndefined();
  });

  it('拒绝内部 HMAC 上下文（无 bot key）', async () => {
    const { guard, agentApiKeyService } = createGuard();
    const req: any = { headers: {}, userContext: { employeeId: 'e1', role: 'system' } };

    await expect(guard.canActivate(contextFor(req))).rejects.toThrow(UnauthorizedException);
    expect(agentApiKeyService.resolveAgentByKey).not.toHaveBeenCalled();
  });

  it('缺少 Bearer 时拒绝', async () => {
    const { guard } = createGuard();
    await expect(guard.canActivate(contextFor({ headers: {} }))).rejects.toThrow(UnauthorizedException);
  });

  it('无效 bot key 拒绝', async () => {
    const { guard, agentApiKeyService } = createGuard();
    agentApiKeyService.resolveAgentByKey.mockResolvedValue(null);

    await expect(
      guard.canActivate(contextFor({ headers: { authorization: 'Bearer sk-agent-invalid' } })),
    ).rejects.toThrow('Invalid agent API key');
  });
});
