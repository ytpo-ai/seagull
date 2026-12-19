import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { GatewayAuthGuard } from './gateway-auth.guard';

jest.mock('@libs/auth', () => ({
  verifyEmployeeToken: jest.fn(),
}));

const { verifyEmployeeToken } = jest.requireMock('@libs/auth') as {
  verifyEmployeeToken: jest.Mock;
};

describe('GatewayAuthGuard', () => {
  const originalJwtSecret = process.env.JWT_SECRET;

  const createContext = (req: any): ExecutionContext => ({
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as ExecutionContext);

  const createEmployeeModel = (role = 'admin') => ({
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({ role }),
        }),
      }),
    }),
  });

  const createProjectApiKeyModel = () => ({
    findOne: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null), // 默认无匹配
    }),
    updateOne: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({}),
    }),
  });

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.JWT_SECRET = 'gateway-jwt-secret';
  });

  afterEach(() => {
    process.env.JWT_SECRET = originalJwtSecret;
  });

  it('allows public path without token', async () => {
    const guard = new GatewayAuthGuard(createEmployeeModel() as any, createProjectApiKeyModel() as any);
    const req = {
      originalUrl: '/api/auth/verify',
      headers: {},
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
  });

  it('throws when bearer token is missing', async () => {
    const guard = new GatewayAuthGuard(createEmployeeModel() as any, createProjectApiKeyModel() as any);
    const req = {
      originalUrl: '/api/agents',
      headers: {},
    };

    await expect(guard.canActivate(createContext(req))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('hydrates role from employee profile', async () => {
    verifyEmployeeToken.mockReturnValue({
      employeeId: 'emp-1',
      email: 'coder-van@test.local',
      exp: Date.now() + 60_000,
    });
    const guard = new GatewayAuthGuard(createEmployeeModel('admin') as any, createProjectApiKeyModel() as any);
    const req: any = {
      originalUrl: '/api/agents/runtime/runs/run-1',
      headers: {
        authorization: 'Bearer test-token',
      },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.userContext).toMatchObject({
      employeeId: 'emp-1',
      email: 'coder-van@test.local',
      role: 'admin',
    });
  });

  it('authenticates with valid Project API Key (sk-proj-)', async () => {
    const apiKeyModel = createProjectApiKeyModel();
    apiKeyModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        id: 'key-123',
        _id: 'key-123',
        projectId: 'project-abc',
        name: '外部系统A',
        agentIds: ['agent-1', 'agent-2'],
        keyHash: expect.any(String),
        isActive: true,
      }),
    });

    const guard = new GatewayAuthGuard(createEmployeeModel() as any, apiKeyModel as any);
    const req: any = {
      originalUrl: '/api/agents',
      headers: {
        authorization: 'Bearer sk-proj-abc123def456',
      },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.userContext).toMatchObject({
      employeeId: 'proj-key:key-123',
      role: 'project-api-key',
    });
    expect(req.projectApiKeyContext).toMatchObject({
      authMode: 'project-api-key',
      projectId: 'project-abc',
      allowedAgentIds: ['agent-1', 'agent-2'],
      keyName: '外部系统A',
    });
  });

  it('rejects invalid Project API Key', async () => {
    const guard = new GatewayAuthGuard(createEmployeeModel() as any, createProjectApiKeyModel() as any);
    const req: any = {
      originalUrl: '/api/agents',
      headers: {
        authorization: 'Bearer sk-proj-invalid-key',
      },
    };

    await expect(guard.canActivate(createContext(req))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('passes through connector client key (sk-connector-) to agents', async () => {
    const guard = new GatewayAuthGuard(createEmployeeModel() as any, createProjectApiKeyModel() as any);
    const req: any = {
      originalUrl: '/api/v1/mcp',
      headers: {
        authorization: 'Bearer sk-connector-abc123def456',
      },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.connectorKeyContext).toMatchObject({ authMode: 'connector-key' });
    expect(req.userContext).toMatchObject({
      employeeId: 'connector-key:passthrough',
      role: 'connector-key',
    });
  });
});
