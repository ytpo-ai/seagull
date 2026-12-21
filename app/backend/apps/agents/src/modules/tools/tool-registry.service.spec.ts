import { BOT_SESSION_AUTH_DESCRIPTION, ToolRegistryService } from './tool-registry.service';

describe('ToolRegistryService', () => {
  it('returns normalized input contract from implementation parameters', async () => {
    const toolModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          id: 'tool-1',
          implementation: {
            parameters: {
              query: { type: 'string', description: 'search query' },
            },
          },
        }),
      }),
    };

    const service = new ToolRegistryService(toolModel as any, {} as any, {} as any, {} as any);
    const contract = await service.getToolInputContract('tool-1');

    expect(contract).toEqual({
      toolId: 'tool-1',
      schema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'search query',
            enum: undefined,
          },
          botSessionAuth: {
            type: 'string',
            description: BOT_SESSION_AUTH_DESCRIPTION,
          },
        },
      },
    });
  });

  it('normalizes shorthand string format parameters to JSON Schema', async () => {
    const toolModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          id: 'builtin.engineering.mcp.requirement.update-status',
          implementation: {
            parameters: {
              requirementId: 'string',
              status: 'string',
              note: 'string',
              taskType: 'string',
            },
          },
        }),
      }),
    };

    const service = new ToolRegistryService(toolModel as any, {} as any, {} as any, {} as any);
    const contract = await service.getToolInputContract('builtin.engineering.mcp.requirement.update-status');

    expect(contract).not.toBeNull();
    expect(contract!.schema).toEqual({
      type: 'object',
      properties: {
        requirementId: { type: 'string' },
        status: { type: 'string' },
        note: { type: 'string' },
        taskType: { type: 'string' },
        botSessionAuth: { type: 'string', description: BOT_SESSION_AUTH_DESCRIPTION },
      },
    });
    // Ensure properties is not empty (the bug produced {})
    expect(Object.keys((contract!.schema as any).properties).length).toBe(5);
  });

  it('handles mixed shorthand and object format parameters', async () => {
    const toolModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          id: 'tool-mixed',
          implementation: {
            parameters: {
              name: 'string',
              action: { type: 'string', enum: ['create', 'update'], description: 'action type' },
              count: 'number',
            },
          },
        }),
      }),
    };

    const service = new ToolRegistryService(toolModel as any, {} as any, {} as any, {} as any);
    const contract = await service.getToolInputContract('tool-mixed');

    expect(contract).not.toBeNull();
    const properties = (contract!.schema as any).properties;
    expect(properties.name).toEqual({ type: 'string' });
    expect(properties.action).toEqual({ type: 'string', enum: ['create', 'update'], description: 'action type' });
    expect(properties.count).toEqual({ type: 'number' });
    expect(properties.botSessionAuth).toEqual({ type: 'string', description: BOT_SESSION_AUTH_DESCRIPTION });
  });

  it('injects optional botSessionAuth into toMcpTool inputSchema without marking it required', () => {
    const service = new ToolRegistryService({} as any, {} as any, {} as any, {} as any);
    const tool = {
      canonicalId: 'builtin.work.message.create',
      description: 'send message',
      inputSchema: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string', description: 'message title' },
        },
      },
    };

    const mcpTool = service.toMcpTool(tool as any);

    expect(mcpTool.name).toBe('builtin.work.message.create');
    expect((mcpTool.inputSchema as any).properties.botSessionAuth).toEqual({
      type: 'string',
      description: BOT_SESSION_AUTH_DESCRIPTION,
    });
    expect((mcpTool.inputSchema as any).required).toEqual(['title']);
    expect((mcpTool.inputSchema as any).required).not.toContain('botSessionAuth');
  });

  it('injects botSessionAuth even when the tool has no input schema', () => {
    const service = new ToolRegistryService({} as any, {} as any, {} as any, {} as any);
    const tool = { canonicalId: 'builtin.work.checkin.create', description: 'check in' };

    const mcpTool = service.toMcpTool(tool as any);

    expect((mcpTool.inputSchema as any).type).toBe('object');
    expect((mcpTool.inputSchema as any).properties.botSessionAuth).toEqual({
      type: 'string',
      description: BOT_SESSION_AUTH_DESCRIPTION,
    });
  });
});
