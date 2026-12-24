import { ToolExecutionDispatcherService } from './tool-execution-dispatcher.service';

describe('ToolExecutionDispatcherService', () => {
  const createService = () => {
    const modelToolHandler = { listSystemModels: jest.fn() };
    const skillToolHandler = { listSkillsByTitle: jest.fn(), createSkillByMcp: jest.fn() };
    const auditToolHandler = { listHumanOperationLogs: jest.fn() };
    const meetingToolHandler = { listMeetings: jest.fn() };
    const webToolsService = { performWebSearchExa: jest.fn() };
    const agentMasterToolHandler = { getAgentsMcpList: jest.fn() };
    const agentRoleToolHandler = { listAgentRolesByMcp: jest.fn() };
    const communicationToolHandler = { sendSlackMessage: jest.fn() };
    const taskToolHandler = { update: jest.fn() };
    const checkinToolHandler = { checkin: jest.fn() };
    const numberToolHandler = { reserve: jest.fn() };
    const projectToolHandler = { show: jest.fn() };
    const toolRegistryService = { getToolInputContract: jest.fn() };
    const mcpClientToolHandler = { callTool: jest.fn() };

    const service = new ToolExecutionDispatcherService(
      modelToolHandler as any,
      skillToolHandler as any,
      auditToolHandler as any,
      meetingToolHandler as any,
      webToolsService as any,
      agentMasterToolHandler as any,
      agentRoleToolHandler as any,
      communicationToolHandler as any,
      taskToolHandler as any,
      checkinToolHandler as any,
      numberToolHandler as any,
      projectToolHandler as any,
      toolRegistryService as any,
      mcpClientToolHandler as any,
    );

    return {
      service,
      agentMasterToolHandler,
      numberToolHandler,
      projectToolHandler,
      toolRegistryService,
      mcpClientToolHandler,
    };
  };

  it('dispatches agent list tool to agent master handler', async () => {
    const { service, agentMasterToolHandler } = createService();
    agentMasterToolHandler.getAgentsMcpList.mockResolvedValue({ total: 1, agents: [] });

    const result = await service.executeToolImplementation(
      { id: 'builtin.agent.bot.list' } as any,
      { limit: 10 },
      'agent-1',
    );

    expect(agentMasterToolHandler.getAgentsMcpList).toHaveBeenCalledWith({ limit: 10 }, undefined);
    expect(result).toEqual({ total: 1, agents: [] });
  });

  it('passes execution context to agent list tool', async () => {
    const { service, agentMasterToolHandler } = createService();
    agentMasterToolHandler.getAgentsMcpList.mockResolvedValue({ total: 1, agents: [] });

    const executionContext = { collaborationContext: { projectId: 'proj-1' } };
    await service.executeToolImplementation(
      { id: 'builtin.agent.bot.list' } as any,
      { limit: 10 },
      'agent-1',
      executionContext as any,
    );

    expect(agentMasterToolHandler.getAgentsMcpList).toHaveBeenCalledWith({ limit: 10 }, executionContext);
  });

  it('returns tool schema for assigned tool', async () => {
    const { service, toolRegistryService } = createService();
    toolRegistryService.getToolInputContract.mockResolvedValue({
      toolId: 'builtin.agent.bot.list',
      schema: { type: 'object', properties: { limit: { type: 'number' } } },
    });

    const result = await service.executeToolImplementation(
      { id: 'builtin.system.tool.show-schema' } as any,
      { toolId: 'builtin.agent.bot.list' },
      'agent-1',
      { assignedToolIds: ['builtin.agent.bot.list'] } as any,
    );

    expect(result).toEqual({
      toolId: 'builtin.agent.bot.list',
      found: true,
      schema: { type: 'object', properties: { limit: { type: 'number' } } },
      hint: expect.stringContaining('工具参数契约 builtin.agent.bot.list:'),
    });
  });

  it('rejects tool schema query for unassigned tool', async () => {
    const { service } = createService();
    await expect(
      service.executeToolImplementation(
        { id: 'builtin.system.tool.show-schema' } as any,
        { toolId: 'builtin.agent.bot.list' },
        'agent-1',
        { assignedToolIds: ['builtin.meeting.meeting.list'] } as any,
      ),
    ).rejects.toThrow('tool schema access denied');
  });

  it('routes mcp_client implementation to mcp client handler', async () => {
    const { service, mcpClientToolHandler } = createService();
    mcpClientToolHandler.callTool.mockResolvedValue({ ok: 1 });

    const tool = {
      id: 'mcp.slack.send',
      implementation: { type: 'mcp_client' },
      config: { mcpServerId: 'srv-1', mcpToolName: 'slack_send' },
    };
    const result = await service.executeToolImplementation(tool as any, { channel: '#x' }, 'agent-1');

    expect(mcpClientToolHandler.callTool).toHaveBeenCalledWith(tool, { channel: '#x' }, 'agent-1');
    expect(result).toEqual({ ok: 1 });
  });

  it('dispatches number reserve tool to number handler', async () => {
    const { service, numberToolHandler } = createService();
    numberToolHandler.reserve.mockResolvedValue({ numbers: ['REQ-0222'] });

    const executionContext = { auth: { mode: 'agent-api-key' } };
    const result = await service.executeToolImplementation(
      { id: 'builtin.work.number.reserve' } as any,
      { kind: 'requirement' },
      'agent-1',
      executionContext as any,
    );

    expect(numberToolHandler.reserve).toHaveBeenCalledWith(
      { kind: 'requirement' },
      'agent-1',
    );
    expect(result).toEqual({ numbers: ['REQ-0222'] });
  });

  it('dispatches project show tool to project handler', async () => {
    const { service, projectToolHandler } = createService();
    projectToolHandler.show.mockResolvedValue({ id: 'proj-1' });

    const executionContext = { actor: { employeeId: 'emp-1' } };
    const result = await service.executeToolImplementation(
      { id: 'builtin.work.project.show' } as any,
      { projectId: 'proj-1' },
      'agent-1',
      executionContext as any,
    );

    expect(projectToolHandler.show).toHaveBeenCalledWith(
      { projectId: 'proj-1' },
      'agent-1',
      executionContext,
    );
    expect(result).toEqual({ id: 'proj-1' });
  });
});
