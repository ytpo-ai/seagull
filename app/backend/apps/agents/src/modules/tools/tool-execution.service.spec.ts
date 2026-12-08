import { ToolExecutionService } from './tool-execution.service';

describe('ToolExecutionService', () => {
  function createLeanModel<T>(doc: T) {
    return {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(doc),
          }),
        }),
      }),
    };
  }

  /** 构造 ToolExecutionService（参数顺序：toolModel / executionModel / agentModel / governance / dispatcher / registry）。 */
  function createService(agentModel: any, registry: any = {}) {
    return new ToolExecutionService(
      {} as any,
      {} as any,
      agentModel as any,
      { getGovernancePolicy: jest.fn(), getIdempotencyKey: jest.fn() } as any,
      {} as any,
      registry as any,
    );
  }

  afterEach(() => {
    delete process.env.TOOLS_AUTH_STRICT_PERMISSIONS;
  });

  it('throws when target tool is not found', async () => {
    const service = createService({} as any, { getTool: jest.fn().mockResolvedValue(null) });

    await expect(service.executeTool('missing.tool', 'agent-1', {})).rejects.toThrow('Tool not found: missing.tool');
  });

  it('allows builtinForAllBots tool execution without explicit assignment', async () => {
    process.env.TOOLS_AUTH_STRICT_PERMISSIONS = 'true';

    const agentModel = createLeanModel({
      id: 'agent-1',
      tier: 'executor',
      tools: [],
      isActive: true,
    });

    const service = createService(agentModel);

    await expect(
      (service as any).authorizeToolExecution(
        {
          id: 'builtin.work.message.create',
          canonicalId: 'builtin.work.message.create',
          enabled: true,
          builtinForAllBots: true,
          requiredPermissions: [],
        },
        'agent-1',
      ),
    ).resolves.toBeUndefined();
  });

  it('rejects non-builtinForAllBots tool when assignment is enforced and tool is missing', async () => {
    process.env.TOOLS_AUTH_STRICT_PERMISSIONS = 'true';

    const agentModel = createLeanModel({
      id: 'agent-1',
      tier: 'executor',
      tools: [],
      isActive: true,
    });

    const service = createService(agentModel);

    await expect(
      (service as any).authorizeToolExecution(
        {
          id: 'builtin.meeting.meeting.show',
          canonicalId: 'builtin.meeting.meeting.show',
          enabled: true,
          builtinForAllBots: false,
          requiredPermissions: [],
        },
        'agent-1',
      ),
    ).rejects.toThrow('Tool not assigned: builtin.meeting.meeting.show');
  });

  it('已分配的工具即可执行：缺少 agent.permissions 不再拦截（REQ-0198）', async () => {
    const agentModel = createLeanModel({
      id: 'agent-1',
      tier: 'executor',
      tools: ['builtin.work.task.update'],
      permissions: [],
      isActive: true,
    });

    const service = createService(agentModel);

    await expect(
      (service as any).authorizeToolExecution(
        {
          id: 'builtin.work.task.update',
          canonicalId: 'builtin.work.task.update',
          enabled: true,
          builtinForAllBots: false,
          requiredPermissions: [{ id: 'task_write', name: 'Task Write', level: 'intermediate' }],
        },
        'agent-1',
      ),
    ).resolves.toBeUndefined();
  });
});
