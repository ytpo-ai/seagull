import { AgentService } from './agent.service';
import { BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
describe('AgentService agent lookup query', () => {
  it('uses id lookup for non-ObjectId identifiers', () => {
    const service = Object.create(AgentService.prototype);
    const query = service['buildAgentLookupQuery']('executive-lead');

    expect(query).toEqual({ id: 'executive-lead' });
  });

  it('supports both _id and id for ObjectId-like identifiers', () => {
    const service = Object.create(AgentService.prototype);
    const query = service['buildAgentLookupQuery']('507f1f77bcf86cd799439011');

    expect(query).toEqual({
      $or: [
        { _id: '507f1f77bcf86cd799439011' },
        { id: '507f1f77bcf86cd799439011' },
      ],
    });
  });
});

describe('AgentService tier resolution', () => {
  it('throws for mismatched tier by default', () => {
    const service = Object.create(AgentService.prototype) as AgentService;

    expect(() =>
      service['resolveAgentTierOrThrow']('manager', 'executive-lead', 'core_kernel'),
    ).toThrow(BadRequestException);
  });

  it('coerces mismatched tier when coercion is enabled', () => {
    const service = Object.create(AgentService.prototype) as AgentService;
    (service as any).logger = new Logger('AgentServiceTest');
    jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);

    const tier = service['resolveAgentTierOrThrow']('manager', 'executive-lead', 'core_kernel', true);

    expect(tier).toBe('core_kernel');
    expect((service as any).logger.warn).toHaveBeenCalled();
  });

  it('allows explicit tier when role-tier constraint is disabled', () => {
    const service = Object.create(AgentService.prototype) as AgentService;

    const tier = service['resolveAgentTierOrThrow'](
      'manager',
      'temporary-worker',
      'intern',
      false,
      false,
    );

    expect(tier).toBe('manager');
  });
});

describe('AgentService prompt template ref normalization', () => {
  it('normalizes valid promptTemplateRef', () => {
    const service = Object.create(AgentService.prototype) as AgentService;
    const normalized = service['normalizePromptTemplateRef']({
      scene: ' technical ',
      role: ' engineering:frontend-developer ',
    });

    expect(normalized).toEqual({
      scene: 'technical',
      role: 'engineering:frontend-developer',
    });
  });

  it('returns undefined when promptTemplateRef is null', () => {
    const service = Object.create(AgentService.prototype) as AgentService;
    expect(service['normalizePromptTemplateRef'](null)).toBeUndefined();
  });

  it('throws when promptTemplateRef is missing scene or role', () => {
    const service = Object.create(AgentService.prototype) as AgentService;
    expect(() => service['normalizePromptTemplateRef']({ scene: 'technical', role: '' })).toThrow(BadRequestException);
  });
});

describe('AgentService updateAgent tier behavior', () => {
  const buildService = () => {
    const agentModel = {
      findByIdAndUpdate: jest.fn(),
    } as any;

    const memoEventBus = {
      emit: jest.fn(),
    } as any;

    const agentRoleService = {
      assertRoleExists: jest.fn(),
      getRoleById: jest.fn(),
      ensureToolsWithinRolePermissionWhitelist: jest.fn(),
      inheritRoleProfilePermissions: jest.fn(),
    } as any;

    const service = new AgentService(
      agentModel,
      {} as any,
      memoEventBus,
      agentRoleService,
      {} as any,
      { claim: jest.fn() } as any,
    );

    return { service, agentModel, memoEventBus, agentRoleService };
  };

  it('updates tier to explicit value when role is unchanged', async () => {
    const { service, agentModel, agentRoleService } = buildService();
    const existingAgent = {
      _id: 'mongo-id',
      id: 'agent-1',
      roleId: 'role-1',
      tier: 'intern',
    } as any;

    jest.spyOn(service, 'getAgent').mockResolvedValue(existingAgent);
    agentRoleService.getRoleById.mockResolvedValue({
      id: 'role-1',
      code: 'temporary-worker',
      tier: 'intern',
      status: 'active',
    });
    agentModel.findByIdAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ ...existingAgent, tier: 'executor' }),
    });

    await service.updateAgent('agent-1', { tier: 'executor' } as any);

    expect(agentModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'mongo-id',
      expect.objectContaining({ tier: 'executor' }),
      { new: true },
    );
    expect(agentRoleService.assertRoleExists).not.toHaveBeenCalled();
  });

  it('非管理员提交 claimable 更新抛 403（REQ-0279）', async () => {
    const { service } = buildService();
    const existingAgent = { _id: 'mongo-id', id: 'agent-1', roleId: 'role-1', tier: 'intern' } as any;
    jest.spyOn(service, 'getAgent').mockResolvedValue(existingAgent);

    await expect(
      service.updateAgent('agent-1', { claimable: false } as any, { employeeId: 'emp-a', role: 'junior' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('管理员可更新 claimable（REQ-0279）', async () => {
    const { service, agentModel, agentRoleService } = buildService();
    const existingAgent = { _id: 'mongo-id', id: 'agent-1', roleId: 'role-1', tier: 'intern' } as any;
    jest.spyOn(service, 'getAgent').mockResolvedValue(existingAgent);
    agentRoleService.getRoleById.mockResolvedValue({
      id: 'role-1',
      code: 'temporary-worker',
      tier: 'intern',
      status: 'active',
    });
    agentModel.findByIdAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ ...existingAgent, claimable: false }),
    });

    await service.updateAgent('agent-1', { claimable: false } as any, { role: 'founder' });

    expect(agentModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'mongo-id',
      expect.objectContaining({ claimable: false }),
      { new: true },
    );
  });

  it('keeps tier untouched when editing non-tier fields', async () => {
    const { service, agentModel, agentRoleService } = buildService();
    const existingAgent = {
      _id: 'mongo-id',
      id: 'agent-2',
      roleId: 'role-1',
      tier: 'intern',
    } as any;

    jest.spyOn(service, 'getAgent').mockResolvedValue(existingAgent);
    agentRoleService.getRoleById.mockResolvedValue({
      id: 'role-1',
      code: 'temporary-worker',
      tier: 'intern',
      status: 'active',
    });
    agentModel.findByIdAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ ...existingAgent, name: 'new name' }),
    });

    await service.updateAgent('agent-2', { name: 'new name' } as any);

    expect(agentModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'mongo-id',
      expect.not.objectContaining({ tier: expect.any(String) }),
      { new: true },
    );
  });
});

describe('AgentService assistant template listing', () => {
  it('returns global template and position templates', async () => {
    const agentModel = {
      find: jest.fn().mockReturnValue({
        exec: async () => [
          { id: 'g', name: '全局模版', assistantTemplateScope: 'global' },
          { id: 'p1', name: '研发模版', assistantTemplateScope: 'position', assistantTemplatePosition: 'engineering' },
          { id: 'legacy', name: '产品模版', assistantTemplatePosition: 'product' },
        ],
      }),
    } as any;
    const service = new AgentService(agentModel, {} as any, {} as any, {} as any, {} as any, { claim: jest.fn() } as any);

    const result = await service.listAssistantTemplates();

    expect(result.global).toEqual({ agentId: 'g', name: '全局模版' });
    expect(result.positions).toHaveLength(2);
    expect(result.positions.map((p) => p.position).sort()).toEqual(['engineering', 'product']);
  });
});

describe('AgentService builtin skill binding', () => {
  const queryResult = <T>(value: T) => {
    const chain: any = {
      exec: jest.fn().mockResolvedValue(value),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
    };
    return chain;
  };

  const buildService = (builtinSkillIds: string[] = ['skill-receipt']) => {
    const savedAgents: any[] = [];
    const AgentMock: any = function (this: any, data: any) {
      Object.assign(this, data);
      this.save = jest.fn().mockImplementation(async () => {
        const saved = { ...data, id: 'new-agent' };
        savedAgents.push(saved);
        return saved;
      });
    };
    AgentMock.find = jest.fn((query: any) => {
      if (query?.builtinForAllBots === true) {
        return queryResult(builtinSkillIds.map((id) => ({ id })));
      }
      return queryResult([
        { id: 'skill-custom' },
        ...builtinSkillIds.map((id) => ({ id })),
      ]);
    });
    AgentMock.findOne = jest.fn(() => queryResult(null));

    const skillModel = {
      find: jest.fn((query: any) => {
        if (query?.builtinForAllBots === true) {
          return queryResult(builtinSkillIds.map((id) => ({ id })));
        }
        return queryResult([{ id: 'skill-custom' }, ...builtinSkillIds.map((id) => ({ id }))]);
      }),
    };

    const memoEventBus = { emit: jest.fn() } as any;
    const agentRoleService = {
      assertRoleExists: jest.fn().mockResolvedValue({
        code: 'human-exclusive-assistant',
        name: '专属助理',
        tier: 'executor',
        promptTemplate: '',
      }),
    } as any;

    const seatClaimService = { claim: jest.fn().mockResolvedValue({}) } as any;
    const service = new AgentService(
      AgentMock,
      skillModel as any,
      memoEventBus,
      agentRoleService,
      {} as any,
      seatClaimService,
    );

    return { service, skillModel, savedAgents, seatClaimService };
  };

  const buildPayload = () => ({
    name: '专属助理',
    roleId: 'role-assistant',
    tier: 'executor' as any,
    model: { id: 'model-1', name: 'Model', provider: 'openai', model: 'gpt-4o' } as any,
    skills: ['skill-custom'],
    defaultActiveSkillIds: ['skill-custom'],
  });

  it('binds builtin skills to newly created agents, including the exclusive assistant', async () => {
    const { service, savedAgents } = buildService(['skill-receipt']);

    await service.createAgent(buildPayload() as any);

    expect(savedAgents).toHaveLength(1);
    expect(savedAgents[0].skills).toEqual(['skill-custom', 'skill-receipt']);
    expect(savedAgents[0].defaultActiveSkillIds).toEqual(['skill-custom', 'skill-receipt']);
  });

  it('skips builtin binding when no builtin skill is synchronized', async () => {
    const { service, savedAgents } = buildService([]);

    await service.createAgent(buildPayload() as any);

    expect(savedAgents).toHaveLength(1);
    expect(savedAgents[0].skills).toEqual(['skill-custom']);
    expect(savedAgents[0].defaultActiveSkillIds).toEqual(['skill-custom']);
  });

  it('非管理员创建 bot：记录 createdBy 并自动 creator 绑定（REQ-0279）', async () => {
    const { service, savedAgents, seatClaimService } = buildService();

    await service.createAgent(buildPayload() as any, { employeeId: 'emp-a', role: 'junior' });

    expect(savedAgents[0].createdBy).toBe('emp-a');
    expect(savedAgents[0].claimable).toBe(true);
    expect(seatClaimService.claim).toHaveBeenCalledWith('new-agent', 'emp-a', { boundBy: 'creator' });
  });

  it('管理员创建 bot：不自动认领，且可写入 claimable=false（REQ-0279）', async () => {
    const { service, savedAgents, seatClaimService } = buildService();

    await service.createAgent(
      { ...buildPayload(), claimable: false } as any,
      { employeeId: 'emp-admin', role: 'founder' },
    );

    expect(savedAgents[0].createdBy).toBe('emp-admin');
    expect(savedAgents[0].claimable).toBe(false);
    expect(seatClaimService.claim).not.toHaveBeenCalled();
  });
});
