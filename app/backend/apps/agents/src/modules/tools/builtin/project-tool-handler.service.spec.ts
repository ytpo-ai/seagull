import { ProjectToolHandler } from './project-tool-handler.service';

const mockQuery = (result: any) => {
  const query: any = {
    select: jest.fn(() => query),
    lean: jest.fn(() => query),
    exec: jest.fn().mockResolvedValue(result),
  };
  return query;
};

const createHandler = () => {
  const internalApiClient = { getProject: jest.fn() };
  const employeeModel = { find: jest.fn() };
  const agentModel = { find: jest.fn() };
  const seatClaimModel = { findOne: jest.fn() };
  const handler = new ProjectToolHandler(
    internalApiClient as any,
    employeeModel as any,
    agentModel as any,
    seatClaimModel as any,
  );
  return { handler, internalApiClient, employeeModel, agentModel, seatClaimModel };
};

describe('ProjectToolHandler', () => {
  it('returns project info with named members (admin flagged) and project bots', async () => {
    const { handler, internalApiClient, employeeModel, agentModel, seatClaimModel } = createHandler();
    internalApiClient.getProject.mockResolvedValue({
      id: 'proj-1',
      name: 'Seagull',
      slug: 'seagull',
      description: '云端项目',
      adminIds: ['emp-1'],
      memberIds: ['emp-1', 'emp-2'],
    });
    employeeModel.find.mockReturnValue(
      mockQuery([
        { id: 'emp-1', name: '张三' },
        { id: 'emp-2', name: '李四' },
      ]),
    );
    agentModel.find.mockReturnValue(
      mockQuery([
        { id: 'bot-1', no: 'B0001', name: '开发助理', capabilities: ['coding', 'review'], projectId: 'proj-1' },
      ]),
    );

    const result = await handler.show(
      { projectId: 'proj-1' },
      'agent-1',
      { actor: { employeeId: 'emp-1' } },
    );

    expect(internalApiClient.getProject).toHaveBeenCalledWith('proj-1', 'emp-1');
    expect(seatClaimModel.findOne).not.toHaveBeenCalled();
    expect(employeeModel.find).toHaveBeenCalledWith({ id: { $in: ['emp-1', 'emp-2'] } });
    expect(agentModel.find).toHaveBeenCalledWith({ isActive: true, projectId: 'proj-1' });
    expect(result).toEqual({
      id: 'proj-1',
      name: 'Seagull',
      slug: 'seagull',
      description: '云端项目',
      members: [
        { employeeId: 'emp-1', name: '张三', isAdmin: true },
        { employeeId: 'emp-2', name: '李四', isAdmin: false },
      ],
      bots: [
        {
          id: 'bot-1',
          no: 'B0001',
          name: '开发助理',
          capabilities: ['coding', 'review'],
          projectId: 'proj-1',
        },
      ],
    });
  });

  it('resolves acting employee from seat claim when actor is the bot fallback', async () => {
    const { handler, internalApiClient, employeeModel, agentModel, seatClaimModel } = createHandler();
    seatClaimModel.findOne.mockReturnValue(mockQuery({ employeeId: 'emp-2' }));
    internalApiClient.getProject.mockResolvedValue({
      id: 'proj-1',
      name: 'Seagull',
      adminIds: [],
      memberIds: ['emp-2'],
    });
    employeeModel.find.mockReturnValue(mockQuery([{ id: 'emp-2', name: '李四' }]));
    agentModel.find.mockReturnValue(mockQuery([]));

    const result = await handler.show({ projectId: 'proj-1' }, 'agent-1', {
      actor: { employeeId: 'agent-1' },
    });

    expect(internalApiClient.getProject).toHaveBeenCalledWith('proj-1', 'emp-2');
    expect(seatClaimModel.findOne).toHaveBeenCalledWith({ agentBotId: 'agent-1' });
    expect(result.members).toEqual([{ employeeId: 'emp-2', name: '李四', isAdmin: false }]);
    expect(result.bots).toEqual([]);
  });

  it('prefers relayed auth employeeId over actor and seat claim', async () => {
    const { handler, internalApiClient, employeeModel, agentModel, seatClaimModel } = createHandler();
    internalApiClient.getProject.mockResolvedValue({
      id: 'proj-1',
      name: 'Seagull',
      adminIds: [],
      memberIds: [],
    });
    employeeModel.find.mockReturnValue(mockQuery([]));
    agentModel.find.mockReturnValue(mockQuery([]));

    await handler.show({ projectId: 'proj-1' }, 'agent-1', {
      auth: { mode: 'relayed', employeeId: 'emp-7' },
      actor: { employeeId: 'emp-8' },
    } as any);

    expect(internalApiClient.getProject).toHaveBeenCalledWith('proj-1', 'emp-7');
    expect(seatClaimModel.findOne).not.toHaveBeenCalled();
  });

  it('includes project admins in members even when missing from memberIds', async () => {
    const { handler, internalApiClient, employeeModel, agentModel, seatClaimModel } = createHandler();
    seatClaimModel.findOne.mockReturnValue(mockQuery(null));
    internalApiClient.getProject.mockResolvedValue({
      id: 'proj-1',
      name: 'Seagull',
      adminIds: ['emp-admin'],
      memberIds: ['emp-1'],
    });
    employeeModel.find.mockReturnValue(
      mockQuery([
        { id: 'emp-1', name: '成员' },
        { id: 'emp-admin', name: '管理员' },
      ]),
    );
    agentModel.find.mockReturnValue(mockQuery([]));

    const result = await handler.show({ projectId: 'proj-1' }, 'agent-1');

    expect(result.members).toEqual([
      { employeeId: 'emp-1', name: '成员', isAdmin: false },
      { employeeId: 'emp-admin', name: '管理员', isAdmin: true },
    ]);
  });

  it('requires projectId', async () => {
    const { handler, internalApiClient } = createHandler();
    await expect(handler.show({})).rejects.toThrow('project.show requires projectId');
    expect(internalApiClient.getProject).not.toHaveBeenCalled();
  });

  it('propagates backend member-access rejection', async () => {
    const { handler, internalApiClient, seatClaimModel } = createHandler();
    seatClaimModel.findOne.mockReturnValue(mockQuery({ employeeId: 'emp-outsider' }));
    internalApiClient.getProject.mockRejectedValue(
      new Error('projects_api_request_failed: GET /projects/proj-1 returned 403; response={}'),
    );

    await expect(handler.show({ projectId: 'proj-1' }, 'agent-1')).rejects.toThrow(
      'projects_api_request_failed',
    );
  });
});
