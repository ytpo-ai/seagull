import { InternalConnector } from './internal.connector';

describe('InternalConnector', () => {
  const agent = {
    name: '架构师',
    description: '负责规划',
    roleId: 'role-architect',
    model: { id: 'model-1', provider: 'deepseek', model: 'deepseek-v4', providerId: 'prov-1' },
    skills: ['skill-1'],
  };

  function buildConnector(overrides: { agentModel?: any; agentRoleModel?: any } = {}) {
    const agentModel = overrides.agentModel || {
      findOne: () => ({ exec: async () => agent }),
    };
    const agentRoleModel = overrides.agentRoleModel || {
      findOne: () => ({ lean: () => ({ exec: async () => ({ code: 'technical-architect' }) }) }),
    };
    return new InternalConnector(agentModel as any, agentRoleModel as any);
  }

  it('createSession 返回 SessionInfo，含 contextLayers 解析', async () => {
    const connector = buildConnector();
    const session = await connector.createSession({ connectorType: 'internal', agentId: 'agent-1', scenario: 'plan' });
    expect(session.connectorType).toBe('internal');
    expect(session.agentId).toBe('agent-1');
    expect(session.contextLayers).toEqual(['identity', 'memory', 'plan']);
  });

  it('getContext 返回 RoleContext，含 tier 映射（technical-architect → manager）', async () => {
    const connector = buildConnector();
    const session = await connector.createSession({ connectorType: 'internal', agentId: 'agent-1', scenario: 'chat' });
    const ctx = await connector.getContext(session.sessionId);
    expect(ctx.tier).toBe('manager');
    expect(ctx.roleCode).toBe('technical-architect');
    expect(ctx.model).toEqual({ providerId: 'prov-1', modelId: 'model-1' });
    expect(ctx.skills).toEqual(['skill-1']);
  });

  it('不存在的 agent 抛 NotFound', async () => {
    const connector = buildConnector({
      agentModel: { findOne: () => ({ exec: async () => null }) },
    });
    await expect(
      connector.createSession({ connectorType: 'internal', agentId: 'missing', scenario: 'chat' }),
    ).rejects.toThrow(/Agent not found/);
  });

  it('completeSession 后 getContext 抛 NotFound', async () => {
    const connector = buildConnector();
    const session = await connector.createSession({ connectorType: 'internal', agentId: 'agent-1', scenario: 'chat' });
    await connector.completeSession(session.sessionId);
    await expect(connector.getContext(session.sessionId)).rejects.toThrow(/Session not found/);
  });
});
