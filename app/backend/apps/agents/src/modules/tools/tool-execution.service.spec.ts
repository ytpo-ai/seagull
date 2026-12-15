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

  it('throws when target tool is not found', async () => {
    const service = createService({} as any, { getTool: jest.fn().mockResolvedValue(null) });

    await expect(
      service.executeTool('missing.tool', 'agent-1', {}, undefined, {
        auth: { mode: 'agent-api-key', keyId: 'key-1' },
      }),
    ).rejects.toThrow('Tool not found: missing.tool');
  });

  it('拒绝非 bot key（project-api-key / internal-context / 无凭证）的工具执行', async () => {
    const service = createService({} as any);

    await expect(service.executeTool('builtin.x', 'agent-1', {})).rejects.toThrow(
      'Tool execution requires a bot API key (agent-api-key)',
    );
    await expect(
      service.executeTool('builtin.x', 'agent-1', {}, undefined, {
        auth: { mode: 'project-api-key', keyId: 'k', projectId: 'p1' } as any,
      }),
    ).rejects.toThrow('Tool execution requires a bot API key (agent-api-key)');
    await expect(
      service.executeTool('builtin.x', 'agent-1', {}, undefined, {
        auth: { mode: 'internal-context' } as any,
      }),
    ).rejects.toThrow('Tool execution requires a bot API key (agent-api-key)');
  });

  it('allows builtinForAllBots tool execution without explicit assignment', async () => {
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

  it('已分配的工具即可执行：不再有额外权限校验（REQ-0213 删除 agent.permissions）', async () => {
    const agentModel = createLeanModel({
      id: 'agent-1',
      tier: 'executor',
      tools: ['builtin.work.task.update'],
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
