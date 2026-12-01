import { EmployeeService } from './employee.service';
import { OnboardingStatus } from '../../shared/schemas/employee-onboarding.schema';

describe('EmployeeService onboarding', () => {
  function buildService() {
    const onboardingStore = new Map<string, { employeeId: string; status: OnboardingStatus; assistantAgentId?: string }>();

    const onboardingModel: any = {
      create: async (input: any) => {
        const doc = { ...input };
        onboardingStore.set(doc.employeeId, doc);
        return doc;
      },
      findOne: ({ employeeId }: any) => ({
        exec: async () => {
          const rec = onboardingStore.get(employeeId);
          if (!rec) return null;
          return {
            ...rec,
            save: async function () {
              onboardingStore.set(employeeId, this);
              return this;
            },
          };
        },
        lean: () => ({
          exec: async () => {
            const rec = onboardingStore.get(employeeId);
            return rec ? { ...rec } : null;
          },
        }),
      }),
      updateOne: () => ({ exec: async () => ({}) }),
    };

    const employeeModel: any = {
      findOne: () => ({ exec: async () => null }),
      deleteMany: () => ({ exec: async () => ({ deletedCount: 0 }) }),
    };

    const agentClientService: any = {
      getAgent: async () => null,
      createAgent: async () => ({ id: 'agent-1' }),
    };

    const service = new EmployeeService(employeeModel, onboardingModel, {} as any, agentClientService, {} as any);
    return { service, onboardingStore };
  }

  it('transitions onboarding status and returns null for a missing record', async () => {
    const { service, onboardingStore } = buildService();
    onboardingStore.set('emp-1', { employeeId: 'emp-1', status: OnboardingStatus.PENDING });

    expect((await service.markOnboardingInProgress('emp-1'))?.status).toBe(OnboardingStatus.IN_PROGRESS);
    expect((await service.getOnboarding('emp-1'))?.status).toBe(OnboardingStatus.IN_PROGRESS);
    expect((await service.markOnboardingDone('emp-1'))?.status).toBe(OnboardingStatus.DONE);
    expect((await service.markOnboardingSkipped('emp-1'))?.status).toBe(OnboardingStatus.SKIPPED);
    expect(await service.markOnboardingDone('missing')).toBeNull();
  });
});

describe('EmployeeService assistant template resolution', () => {
  const buildService = (agents: any[], positionCode?: string) => {
    const agentClientService: any = {
      getAllAgents: async () => agents,
      getAgent: async () => null,
      createAgent: async () => ({ id: 'agent-new' }),
      updateAgent: jest.fn(async () => ({})),
    };
    const positionModel: any = {
      findOne: () => ({
        lean: () => ({ exec: async () => (positionCode ? { code: positionCode } : null) }),
      }),
    };
    const service = new EmployeeService({} as any, {} as any, positionModel, agentClientService, {} as any);
    return { service, agentClientService };
  };

  it('prefers position template over global', async () => {
    const { service } = buildService(
      [
        { id: 'pos-agent', name: '岗位模版', assistantTemplatePosition: 'engineering', isActive: true },
        { id: 'global-agent', name: '全局模版', assistantTemplateScope: 'global', isActive: true },
      ],
      'engineering',
    );
    expect(await service.resolveAssistantTemplate('pos-1')).toEqual({
      templateAgentId: 'pos-agent',
      templateAgentName: '岗位模版',
      source: 'position',
    });
  });

  it('falls back to global template when no position template', async () => {
    const { service } = buildService(
      [{ id: 'global-agent', name: '全局模版', assistantTemplateScope: 'global', isActive: true }],
      'engineering',
    );
    expect(await service.resolveAssistantTemplate('pos-1')).toEqual({
      templateAgentId: 'global-agent',
      templateAgentName: '全局模版',
      source: 'global',
    });
  });

  it('falls back to default when no template exists', async () => {
    const { service } = buildService([], 'engineering');
    expect(await service.resolveAssistantTemplate('pos-1')).toEqual({
      templateAgentId: null,
      templateAgentName: null,
      source: 'default',
    });
  });
});

describe('EmployeeService exclusive assistant activation', () => {
  it('activates the bound assistant', async () => {
    const employeeModel: any = {
      findOne: () => ({ exec: async () => ({ exclusiveAssistantAgentId: 'assist-1' }) }),
    };
    const agentClientService: any = {
      updateAgent: jest.fn(async () => ({})),
      getAllAgents: async () => [],
    };
    const service = new EmployeeService(employeeModel, {} as any, {} as any, agentClientService, {} as any);

    await service.activateExclusiveAssistant('emp-1');
    expect(agentClientService.updateAgent).toHaveBeenCalledWith('assist-1', { isActive: true });
  });
});

describe('EmployeeService createAndBindExclusiveAssistant', () => {
  it('creates the assistant as inactive (isActive=false)', async () => {
    const employee: any = {
      id: 'emp-1',
      type: 'human',
      name: '张三',
      email: 'zhangsan@example.com',
      exclusiveAssistantAgentId: undefined,
      aiProxyAgentId: undefined,
      position: undefined,
      positionId: undefined,
      save: async function () {
        return this;
      },
    };
    const employeeModel: any = {
      findOne: jest.fn((query: any) => {
        if (query?.id === 'emp-1') return { exec: async () => employee };
        return { exec: async () => null };
      }),
    };
    const agentClientService: any = {
      getAllAgents: async () => [],
      getAgent: async () => null,
      createAgent: jest.fn(async (data: any) => ({ id: 'assist-new', ...data })),
    };
    const positionModel: any = {
      findOne: () => ({ lean: () => ({ exec: async () => null }) }),
    };
    const service = new EmployeeService(employeeModel, {} as any, positionModel, agentClientService, {} as any);

    await service.createAndBindExclusiveAssistant('emp-1');
    expect(agentClientService.createAgent).toHaveBeenCalledWith(expect.objectContaining({ isActive: false }));
  });

  it('inherits skills and defaultActiveSkillIds from the template', async () => {
    const employee: any = {
      id: 'emp-2',
      type: 'human',
      name: '李四',
      email: 'lisi@example.com',
      exclusiveAssistantAgentId: undefined,
      aiProxyAgentId: undefined,
      position: undefined,
      positionId: undefined,
      save: async function () {
        return this;
      },
    };
    const employeeModel: any = {
      findOne: jest.fn((query: any) => {
        if (query?.id === 'emp-2') return { exec: async () => employee };
        return { exec: async () => null };
      }),
    };
    const agentClientService: any = {
      getAllAgents: async () => [
        {
          id: 'global-agent',
          name: '全局模版',
          assistantTemplateScope: 'global',
          isActive: true,
          skills: ['skill-1', 'skill-2'],
          defaultActiveSkillIds: ['skill-1'],
          tools: ['builtin.foo'],
          model: { id: 'm', name: 'M', provider: 'p', model: 'm' },
        },
      ],
      getAgent: async () => null,
      createAgent: jest.fn(async (data: any) => ({ id: 'assist-new', ...data })),
    };
    const positionModel: any = {
      findOne: () => ({ lean: () => ({ exec: async () => null }) }),
    };
    const service = new EmployeeService(employeeModel, {} as any, positionModel, agentClientService, {} as any);

    await service.createAndBindExclusiveAssistant('emp-2');
    expect(agentClientService.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        skills: ['skill-1', 'skill-2'],
        defaultActiveSkillIds: ['skill-1'],
      }),
    );
  });
});
