import { BadRequestException, HttpStatus, NotFoundException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { EmployeeStatus, EmployeeType } from '../../shared/schemas/employee.schema';
import { hashPassword } from '../../shared/utils/password.util';
import { buildOtpauthUrl, generateTotpSecret, verifyTotp } from '../../shared/utils/totp.util';

jest.mock('../../shared/utils/totp.util', () => ({
  verifyTotp: jest.fn(),
  generateTotpSecret: jest.fn(),
  buildOtpauthUrl: jest.fn(),
}));

const mockedVerifyTotp = verifyTotp as jest.Mock;
const mockedGenerateTotpSecret = generateTotpSecret as jest.Mock;
const mockedBuildOtpauthUrl = buildOtpauthUrl as jest.Mock;

const TEST_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const TEST_PASSWORD = 'Password123';

describe('AuthService', () => {
  const originalRedirectTtl = process.env.LIFE_SCRIPT_REDIRECT_TOKEN_TTL_SECONDS;
  const originalRedirectRateLimitWindow = process.env.LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_WINDOW_SECONDS;
  const originalRedirectRateLimitMax = process.env.LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_MAX;

  const createEmployee = (overrides: Record<string, unknown> = {}) => ({
    id: 'emp-001',
    name: 'Emp One',
    email: 'emp@test.local',
    type: EmployeeType.HUMAN,
    role: 'admin',
    status: EmployeeStatus.ACTIVE,
    passwordHash: hashPassword(TEST_PASSWORD),
    mfaEnabled: false,
    mfaSecret: undefined,
    save: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  });

  const createEmployeeModel = (employee: Record<string, unknown> | null) => ({
    findOne: jest.fn().mockImplementation(() => ({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(employee),
    })),
  });

  const createRedisService = () => ({
    incr: jest.fn().mockResolvedValue(1),
    expire: jest.fn().mockResolvedValue(1),
    set: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(null),
    getdel: jest.fn().mockResolvedValue(null),
    del: jest.fn().mockResolvedValue(1),
  });

  const createSystemSettingService = (requireMfa = false) => ({
    getBool: jest.fn().mockResolvedValue(requireMfa),
  });

  const buildService = (opts: {
    employee?: Record<string, unknown> | null;
    redis?: ReturnType<typeof createRedisService>;
    systemSetting?: ReturnType<typeof createSystemSettingService>;
  } = {}) => {
    const employeeModel = opts.employee !== undefined
      ? createEmployeeModel(opts.employee)
      : createEmployeeModel(null);
    const redis = opts.redis || createRedisService();
    const systemSetting = opts.systemSetting || createSystemSettingService();
    const service = new AuthService(
      employeeModel as any,
      {} as any, // passwordResetModel
      {} as any, // invitationService
      {} as any, // employeeService
      redis as any,
      systemSetting as any,
    );
    return { service, employeeModel, redis, systemSetting };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockedVerifyTotp.mockReset();
    mockedGenerateTotpSecret.mockReset();
    mockedBuildOtpauthUrl.mockReset();
    mockedGenerateTotpSecret.mockReturnValue(TEST_SECRET);
    mockedBuildOtpauthUrl.mockImplementation(
      (secret: string, account: string, issuer: string) =>
        `otpauth://totp/${issuer}:${account}?secret=${secret}`,
    );
    process.env.LIFE_SCRIPT_REDIRECT_TOKEN_TTL_SECONDS = '30';
    process.env.LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_WINDOW_SECONDS = '60';
    process.env.LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_MAX = '10';
  });

  afterEach(() => {
    process.env.LIFE_SCRIPT_REDIRECT_TOKEN_TTL_SECONDS = originalRedirectTtl;
    process.env.LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_WINDOW_SECONDS = originalRedirectRateLimitWindow;
    process.env.LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_MAX = originalRedirectRateLimitMax;
  });

  // ===== 既有：LifeScript 跳转 token =====

  it('issues life-script redirect token and stores payload in redis', async () => {
    const employee = createEmployee({ role: 'admin' });
    const { service, redis } = buildService({ employee });

    const result = await service.generateLifeScriptRedirectToken('emp-001');

    expect(result).toEqual({
      redirectToken: expect.any(String),
      expiresIn: 30,
    });
    expect(redis.expire).toHaveBeenCalledWith('redirect:rate:emp-001', 60);
    expect(redis.set).toHaveBeenCalledWith(
      expect.stringMatching(/^redirect:life-script:[a-f0-9]{64}$/),
      expect.any(String),
      30,
    );

    const [, payload] = redis.set.mock.calls[0] as [string, string, number];
    expect(JSON.parse(payload)).toMatchObject({
      employeeId: 'emp-001',
      email: 'emp@test.local',
      name: 'Emp One',
      role: 'admin',
      issuedAt: expect.any(Number),
    });
  });

  it('throws 429 when redirect token issue rate limit is exceeded', async () => {
    const employee = createEmployee({ role: 'admin' });
    const redis = createRedisService();
    redis.incr.mockResolvedValue(11);
    const { service } = buildService({ employee, redis });

    await expect(service.generateLifeScriptRedirectToken('emp-001')).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('throws when employee does not exist', async () => {
    const { service } = buildService({ employee: null });

    await expect(service.generateLifeScriptRedirectToken('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // ===== 登录两步协议 =====

  it('login: 未绑定且未强制时直接签发 JWT（行为不变）', async () => {
    const employee = createEmployee({ mfaEnabled: false });
    const systemSetting = createSystemSettingService(false);
    const { service } = buildService({ employee, systemSetting });

    const result = await service.login({ email: 'emp@test.local', password: TEST_PASSWORD });

    expect(result).toMatchObject({
      employee: { id: 'emp-001', mfaEnabled: false },
      token: expect.any(String),
    });
    expect(result).not.toHaveProperty('requiresMfa');
  });

  it('login: 已绑定时返回 requiresMfa + mfaToken（不含 JWT）', async () => {
    const employee = createEmployee({ mfaEnabled: true, mfaSecret: TEST_SECRET });
    const systemSetting = createSystemSettingService(false);
    const { service, redis } = buildService({ employee, systemSetting });

    const result = await service.login({ email: 'emp@test.local', password: TEST_PASSWORD });

    expect(result).toMatchObject({
      requiresMfa: true,
      mfaToken: expect.any(String),
      employee: { id: 'emp-001', mfaEnabled: true },
    });
    expect(result).not.toHaveProperty('token');
    expect(result).not.toHaveProperty('secret');
    expect(redis.set).toHaveBeenCalledWith(
      expect.stringMatching(/^auth:mfa:[a-f0-9]{64}$/),
      expect.stringContaining('"purpose":"login"'),
      300,
    );
  });

  it('login: 未绑定但强制时返回 requiresMfaBinding + secret + otpauthUrl', async () => {
    const employee = createEmployee({ mfaEnabled: false });
    const systemSetting = createSystemSettingService(true);
    const { service, redis } = buildService({ employee, systemSetting });

    const result = await service.login({ email: 'emp@test.local', password: TEST_PASSWORD });

    expect(result).toMatchObject({
      requiresMfa: true,
      requiresMfaBinding: true,
      mfaToken: expect.any(String),
      secret: TEST_SECRET,
      otpauthUrl: expect.stringContaining('otpauth://totp/'),
    });
    expect(result).not.toHaveProperty('token');
    expect(redis.set).toHaveBeenCalledWith(
      expect.stringMatching(/^auth:mfa:[a-f0-9]{64}$/),
      expect.stringContaining('"purpose":"bind"'),
      300,
    );
  });

  // ===== loginMfa：锁定 / 失败 / 成功 / 绑定 =====

  it('loginMfa: 锁定中返回 423 与剩余秒数', async () => {
    const employee = createEmployee({ mfaEnabled: true, mfaSecret: TEST_SECRET });
    const redis = createRedisService();
    redis.get.mockImplementation((key: string) => {
      if (key === 'auth:mfa:lock:emp-001') {
        return Promise.resolve(String(Date.now() + 42 * 1000));
      }
      return Promise.resolve(JSON.stringify({ employeeId: 'emp-001', purpose: 'login' }));
    });
    const { service } = buildService({ employee, redis });

    await expect(
      service.loginMfa({ mfaToken: 'some-token', code: '123456' }),
    ).rejects.toMatchObject({ status: 423 });
    expect(mockedVerifyTotp).not.toHaveBeenCalled();
  });

  it('loginMfa: 校验码错误时计数并提示剩余次数', async () => {
    const employee = createEmployee({ mfaEnabled: true, mfaSecret: TEST_SECRET });
    const redis = createRedisService();
    redis.get.mockResolvedValue(JSON.stringify({ employeeId: 'emp-001', purpose: 'login' }));
    redis.incr.mockResolvedValue(1);
    mockedVerifyTotp.mockReturnValue(false);
    const { service } = buildService({ employee, redis });

    await expect(
      service.loginMfa({ mfaToken: 'some-token', code: '000000' }),
    ).rejects.toEqual(expect.objectContaining({ message: '验证码错误，剩余 2 次机会' }));
    expect(redis.expire).toHaveBeenCalledWith('auth:mfa:fail:emp-001', 900);
  });

  it('loginMfa: 第 4 次失败触发递增锁定', async () => {
    const employee = createEmployee({ mfaEnabled: true, mfaSecret: TEST_SECRET });
    const redis = createRedisService();
    redis.get.mockResolvedValue(JSON.stringify({ employeeId: 'emp-001', purpose: 'login' }));
    redis.incr.mockResolvedValue(4);
    mockedVerifyTotp.mockReturnValue(false);
    const { service } = buildService({ employee, redis });

    await expect(
      service.loginMfa({ mfaToken: 'some-token', code: '000000' }),
    ).rejects.toMatchObject({ status: 423 });
    expect(redis.set).toHaveBeenCalledWith(
      'auth:mfa:lock:emp-001',
      expect.any(String),
      60,
    );
  });

  it('loginMfa: 校验成功签发 JWT 并用后即焚 + 清零', async () => {
    const employee = createEmployee({ mfaEnabled: true, mfaSecret: TEST_SECRET });
    const redis = createRedisService();
    redis.get.mockResolvedValue(JSON.stringify({ employeeId: 'emp-001', purpose: 'login' }));
    mockedVerifyTotp.mockReturnValue(true);
    const { service } = buildService({ employee, redis });

    const result = await service.loginMfa({ mfaToken: 'some-token', code: '123456' });

    expect(result).toMatchObject({ employee: { id: 'emp-001' }, token: expect.any(String) });
    expect(redis.getdel).toHaveBeenCalledWith('auth:mfa:some-token');
    expect(redis.del).toHaveBeenCalledWith('auth:mfa:fail:emp-001');
    expect(redis.del).toHaveBeenCalledWith('auth:mfa:lock:emp-001');
  });

  it('loginMfa: purpose=bind 校验成功后落库 mfaSecret/mfaEnabled', async () => {
    const employee = createEmployee({ mfaEnabled: false, mfaSecret: undefined });
    const redis = createRedisService();
    redis.get.mockResolvedValue(
      JSON.stringify({ employeeId: 'emp-001', purpose: 'bind', pendingSecret: TEST_SECRET }),
    );
    mockedVerifyTotp.mockReturnValue(true);
    const { service } = buildService({ employee, redis });

    const result = await service.loginMfa({ mfaToken: 'some-token', code: '123456' });

    expect(result).toMatchObject({ employee: { id: 'emp-001', mfaEnabled: true } });
    expect(employee.save).toHaveBeenCalled();
    expect(employee.mfaSecret).toBe(TEST_SECRET);
    expect(employee.mfaEnabled).toBe(true);
  });

  it('loginMfa: token 已过期返回 400', async () => {
    const employee = createEmployee({ mfaEnabled: true, mfaSecret: TEST_SECRET });
    const redis = createRedisService();
    redis.get.mockResolvedValue(null);
    const { service } = buildService({ employee, redis });

    await expect(
      service.loginMfa({ mfaToken: 'expired', code: '123456' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // ===== 绑定 / 解绑（个人中心） =====

  it('generateMfa: 生成密钥与二维码并写入 pending', async () => {
    const employee = createEmployee({ mfaEnabled: false });
    const { service, redis } = buildService({ employee });

    const result = await service.generateMfa('emp-001');

    expect(result).toEqual({
      secret: TEST_SECRET,
      otpauthUrl: expect.stringContaining('otpauth://totp/'),
    });
    expect(redis.set).toHaveBeenCalledWith('auth:mfa:pending:emp-001', TEST_SECRET, 600);
  });

  it('confirmMfa: 校验通过后落库', async () => {
    const employee = createEmployee({ mfaEnabled: false, mfaSecret: undefined });
    const redis = createRedisService();
    redis.get.mockResolvedValue(TEST_SECRET);
    mockedVerifyTotp.mockReturnValue(true);
    const { service } = buildService({ employee, redis });

    const result = await service.confirmMfa('emp-001', '123456');

    expect(result).toEqual({ mfaEnabled: true });
    expect(employee.mfaSecret).toBe(TEST_SECRET);
    expect(employee.mfaEnabled).toBe(true);
    expect(redis.del).toHaveBeenCalledWith('auth:mfa:pending:emp-001');
  });

  it('disableMfa: 密码正确时解绑', async () => {
    const employee = createEmployee({ mfaEnabled: true, mfaSecret: TEST_SECRET });
    const { service, redis } = buildService({ employee });

    const result = await service.disableMfa('emp-001', TEST_PASSWORD);

    expect(result).toEqual({ mfaEnabled: false });
    expect(employee.mfaSecret).toBeUndefined();
    expect(employee.mfaEnabled).toBe(false);
    expect(redis.del).toHaveBeenCalledWith('auth:mfa:pending:emp-001');
  });

  it('disableMfa: 密码错误时报错', async () => {
    const employee = createEmployee({ mfaEnabled: true, mfaSecret: TEST_SECRET });
    const { service } = buildService({ employee });

    await expect(service.disableMfa('emp-001', 'WrongPassword1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(employee.mfaEnabled).toBe(true);
  });
});
