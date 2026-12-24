import { AgentMasterToolHandler } from './agent-tool-handler.service';

describe('AgentMasterToolHandler', () => {
  it('requires name on createAgentByMcp', async () => {
    const handler = new AgentMasterToolHandler(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await expect(handler.createAgentByMcp({ roleId: 'role-1', modelId: 'model-1' })).rejects.toThrow(
      'agent_master_create_agent requires name',
    );
  });

  it('pushes project scope filtering down to agent query', async () => {
    const agentModel = {
      find: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
    };
    const handler = new AgentMasterToolHandler(
      { find: jest.fn() } as any,
      agentModel as any,
      {
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
          exec: jest.fn().mockResolvedValue([]),
        }),
      } as any,
      {} as any,
      { find: jest.fn() } as any,
      { isReady: jest.fn().mockReturnValue(false) } as any,
      {} as any,
      {} as any,
      {
        getFirstMemoContentMapByKind: jest.fn().mockResolvedValue(new Map()),
      } as any,
      { find: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) }) }) } as any,
      { find: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) }) }) } as any,
    );

    await handler.getAgentsMcpList(
      { limit: 10 },
      { collaborationContext: { projectId: 'proj-1' } } as any,
    );

    expect(agentModel.find).toHaveBeenCalledWith({
      $or: [
        { projectId: 'proj-1' },
        { projectId: { $in: [null, ''] } },
        { projectId: { $exists: false } },
      ],
    });
  });

  it('showAgentByMcp 忽略传入 agentId，只看鉴权上下文中的自身 agentId', async () => {
    const findOne = jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    });
    const agentModel = { findOne } as any;
    const handler = new AgentMasterToolHandler(
      { find: jest.fn() } as any,
      agentModel as any,
      {
        findOne: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }) }) }),
      } as any,
      {} as any,
      { find: jest.fn() } as any,
      { isReady: jest.fn().mockReturnValue(false) } as any,
      {} as any,
      {} as any,
      {
        getFirstMemoContentMapByKind: jest.fn().mockResolvedValue(new Map()),
      } as any,
      { find: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) }) }) } as any,
      { find: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) }) }) } as any,
    );

    // 传入他人的 agentId，应被忽略；仍按自身 agentId 查询（查询结果为 null → 报 bot not found: self-1）。
    await expect(handler.showAgentByMcp({ agentId: 'other-1' }, 'self-1')).rejects.toThrow(
      'bot not found: self-1',
    );

    expect(agentModel.findOne).toHaveBeenCalledWith({ id: 'self-1' });
  });

  it('returns claimed and activeSessions per visible bot', async () => {
    const agentModel = {
      find: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([
          { id: 'bot-1', name: 'Coder', roleId: 'role-1', capabilities: ['coding'], exposed: true, isActive: true },
          { id: 'bot-2', name: 'Idle', roleId: 'role-1', capabilities: [], exposed: true, isActive: true },
        ]),
      }),
    };
    const seatClaimModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([{ agentBotId: 'bot-1' }]),
          }),
        }),
      }),
    };
    const connectorSessionModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([
              { agentId: 'bot-1' },
              { agentId: 'bot-1' },
              { agentId: 'bot-1' },
            ]),
          }),
        }),
      }),
    };
    const handler = new AgentMasterToolHandler(
      { find: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) }) } as any,
      agentModel as any,
      {
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) }),
          lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
        }),
      } as any,
      {} as any,
      { find: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) }) }) } as any,
      { isReady: jest.fn().mockReturnValue(false) } as any,
      {} as any,
      {} as any,
      { getFirstMemoContentMapByKind: jest.fn().mockResolvedValue(new Map()) } as any,
      seatClaimModel as any,
      connectorSessionModel as any,
    );

    const result = await handler.getAgentsMcpList({ limit: 10, includeHidden: true });

    expect(result.agents).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'bot-1', claimed: true, activeSessions: 3, capabilitySet: ['coding'] }),
      expect.objectContaining({ id: 'bot-2', claimed: false, activeSessions: 0 }),
    ]));
    expect(seatClaimModel.find).toHaveBeenCalledWith({ agentBotId: { $in: ['bot-1', 'bot-2'] } });
    expect(connectorSessionModel.find).toHaveBeenCalledWith({
      agentId: { $in: ['bot-1', 'bot-2'] },
      scenario: 'task-execution',
      status: 'active',
    });
  });
});
