import { ConnectorSessionService } from './connector-session.service';

function makeModel(overrides: Record<string, unknown> = {}) {
  return overrides;
}

describe('ConnectorSessionService', () => {
  const agent = {
    id: 'agent-1',
    name: '架构师',
    roleId: 'role-architect',
    isActive: true,
    model: { id: 'model-1', provider: 'deepseek', model: 'deepseek-v4', providerId: 'prov-1' },
    skills: ['skill-1'],
  };

  const role = { code: 'technical-architect' };

  function buildService(overrides: {
    sessionModel?: any;
    agentModel?: any;
    roleModel?: any;
    memoryRouter?: any;
  } = {}) {
    const sessionModel = overrides.sessionModel || {
      create: async (doc: any) => ({ ...doc, _id: 'mongo-id' }),
      findOne: () => ({ exec: async () => null }),
      updateOne: () => ({ exec: async () => undefined }),
    };
    const agentModel = overrides.agentModel || {
      findOne: () => ({ exec: async () => agent }),
    };
    const roleModel = overrides.roleModel || {
      findOne: () => ({ lean: () => ({ exec: async () => role }) }),
    };
    const memoryRouter = overrides.memoryRouter || {
      recall: async () => ({ hits: [], degraded: false }),
    };
    return new ConnectorSessionService(memoryRouter, sessionModel, agentModel, roleModel);
  }

  it('createSession 新建会话并返回 SessionInfo', async () => {
    const service = buildService();
    const session = await service.createSession('agent-1', {
      connectorType: 'opencode',
      agentId: 'agent-1',
      scenario: 'plan',
    });
    expect(session.connectorType).toBe('opencode');
    expect(session.scenario).toBe('plan');
    expect(session.sessionId).toBeTruthy();
    expect(session.contextLayers).toEqual(['identity', 'memory', 'plan']);
  });

  it('createSession 幂等：同 idempotencyKey 复用已有会话（B3）', async () => {
    const existing = {
      sessionId: 'session-existing',
      agentId: 'agent-1',
      connectorType: 'opencode',
      scenario: 'plan',
      contextLayers: ['identity', 'memory', 'plan'],
    };
    let createCalled = false;
    const service = buildService({
      sessionModel: {
        create: async () => {
          createCalled = true;
          return {};
        },
        findOne: () => ({ exec: async () => existing }),
        updateOne: () => ({ exec: async () => undefined }),
      },
    });
    const session = await service.createSession('agent-1', {
      connectorType: 'opencode',
      agentId: 'agent-1',
      scenario: 'plan',
      idempotencyKey: 'idem-1',
    });
    expect(session.sessionId).toBe('session-existing');
    expect(createCalled).toBe(false);
  });

  it('getContext 返回 RoleContext，含 tier 映射（technical-architect → manager）', async () => {
    const service = buildService({
      sessionModel: {
        findOne: () => ({ exec: async () => ({ sessionId: 's1', agentId: 'agent-1', contextLayers: ['identity', 'memory'] }) }),
        updateOne: () => ({ exec: async () => undefined }),
      },
    });
    const ctx = await service.getContext('agent-1', 's1');
    expect(ctx.tier).toBe('manager');
    expect(ctx.roleCode).toBe('technical-architect');
    expect(ctx.model).toEqual({ providerId: 'prov-1', modelId: 'model-1' });
    expect(ctx.skills).toEqual(['skill-1']);
  });

  it('assertOwnedSession：session 归属不匹配抛 Forbidden（B4）', async () => {
    const service = buildService({
      sessionModel: {
        findOne: () => ({ exec: async () => ({ sessionId: 's1', agentId: 'other-agent' }) }),
      },
    });
    await expect(service.assertOwnedSession('agent-1', 's1')).rejects.toThrow(/does not belong/);
  });

  it('assertOwnedSession：session 不存在抛 NotFound', async () => {
    const service = buildService();
    await expect(service.assertOwnedSession('agent-1', 'missing')).rejects.toThrow(/Session not found/);
  });

  it('ensureSession 的 upsert 写入独立 id，避免 id 唯一索引 null 冲突', async () => {
    let captured: { filter?: Record<string, unknown>; update?: Record<string, any> } = {};
    const service = buildService({
      sessionModel: {
        findOneAndUpdate: (filter: Record<string, unknown>, update: Record<string, any>) => {
          captured = { filter, update };
          return {
            exec: async () => ({
              id: 's-1',
              sessionId: 's-1',
              agentId: 'agent-1',
              connectorType: 'rock',
              scenario: 'chat',
              contextLayers: ['identity'],
            }),
          };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
    });

    const session = await service.ensureSession('agent-1', 's-1');

    expect(captured.filter).toEqual({ sessionId: 's-1' });
    expect(captured.update?.$setOnInsert.id).toBe('s-1');
    expect(session.sessionId).toBe('s-1');
  });
});
