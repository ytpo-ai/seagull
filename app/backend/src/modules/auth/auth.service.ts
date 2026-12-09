import { Injectable, Logger, NotFoundException, BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Employee, EmployeeDocument, EmployeeType, EmployeeStatus } from '../../shared/schemas/employee.schema';
import { PasswordReset, PasswordResetDocument } from '../../shared/schemas/password-reset.schema';
import { InvitationService } from '../invitations/invitation.service';
import { EmployeeService } from '../employees/employee.service';
import { AgentRoleTier } from '../../shared/role-tier';
import { v4 as uuidv4 } from 'uuid';
import * as crypto from 'crypto';
import { RedisService } from '@libs/infra';
import {
  hashPassword as hashPasswordValue,
  verifyPassword as verifyPasswordValue,
  getPasswordStrengthError,
} from '../../shared/utils/password.util';
import { createToken, verifyToken, getJwtSecret } from '../../shared/utils/jwt.util';
import {
  SystemSettingService,
  SETTING_REQUIRE_MFA,
} from '../system-settings/system-setting.service';
import {
  verifyTotp,
  generateTotpSecret,
  buildOtpauthUrl,
} from '../../shared/utils/totp.util';

const MFA_TOKEN_TTL_SECONDS = 5 * 60; // mfaToken 一次性短 TTL
const MFA_PENDING_TTL_SECONDS = 10 * 60; // 待确认 secret TTL
const MFA_FAIL_TTL_SECONDS = 15 * 60; // 失败计数空闲窗口
const MFA_FREE_ATTEMPTS = 3; // OTP 码前 N 次免费
const MFA_ISSUER = 'ytpo.ai';
const HTTP_STATUS_LOCKED = 423; // Nest 10 HttpStatus 枚举无 423 LOCKED，用数字常量

export interface LoginDto {
  email: string;
  password: string;
}

export interface LoginEmployee {
  id: string;
  name: string;
  email: string;
  type: string;
  role: string;
  mfaEnabled: boolean;
}

export interface AuthResponse {
  employee: LoginEmployee;
  token: string;
}

export interface MfaRequiredResponse {
  employee: LoginEmployee;
  requiresMfa: true;
  mfaToken: string;
  requiresMfaBinding?: boolean;
  secret?: string;
  otpauthUrl?: string;
}

export type LoginResponse = AuthResponse | MfaRequiredResponse;

export interface LoginMfaDto {
  mfaToken: string;
  code: string;
}

export interface MfaGenerateResponse {
  secret: string;
  otpauthUrl: string;
}

export interface FeishuBindTokenResponse {
  token: string;
  expiresIn: number;
  command: string;
}

export interface RedirectTokenResponse {
  redirectToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtSecret = getJwtSecret();
  private readonly jwtExpiresIn = process.env.JWT_EXPIRES_IN || '7d';
  private readonly feishuBindTokenTtlSeconds = Math.max(60, Number(process.env.FEISHU_BIND_TOKEN_TTL_SECONDS || 300));
  private readonly feishuBindTokenRateLimitWindowSeconds = Math.max(30, Number(process.env.FEISHU_BIND_TOKEN_RATE_LIMIT_WINDOW_SECONDS || 60));
  private readonly feishuBindTokenRateLimitMax = Math.max(1, Number(process.env.FEISHU_BIND_TOKEN_RATE_LIMIT_MAX || 3));
  private readonly lifeScriptRedirectTokenTtlSeconds = Math.max(
    10,
    Number(process.env.LIFE_SCRIPT_REDIRECT_TOKEN_TTL_SECONDS || 30),
  );
  private readonly lifeScriptRedirectTokenRateLimitWindowSeconds = Math.max(
    30,
    Number(process.env.LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_WINDOW_SECONDS || 60),
  );
  private readonly lifeScriptRedirectTokenRateLimitMax = Math.max(
    1,
    Number(process.env.LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_MAX || 10),
  );

  constructor(
    @InjectModel(Employee.name) private employeeModel: Model<EmployeeDocument>,
    @InjectModel(PasswordReset.name) private passwordResetModel: Model<PasswordResetDocument>,
    private readonly invitationService: InvitationService,
    private readonly employeeService: EmployeeService,
    private readonly redisService: RedisService,
    private readonly systemSettingService: SystemSettingService,
  ) {}

  /**
   * 员工登录（两步协议第一步）
   *
   * - 无 mfaEnabled 且 requireMfa=false：直接签发 JWT（现状不变）。
   * - mfaEnabled=true：生成一次性 mfaToken（purpose=login）→ { requiresMfa, mfaToken }。
   * - mfaEnabled=false 且 requireMfa=true：生成一次性 mfaToken（purpose=bind，含 pendingSecret）→
   *   { requiresMfa, requiresMfaBinding, mfaToken, secret, otpauthUrl }。
   */
  async login(dto: LoginDto): Promise<LoginResponse> {
    const employee = await this.employeeModel.findOne({
      email: dto.email.toLowerCase(),
      type: EmployeeType.HUMAN,
    }).exec();

    if (!employee) {
      throw new NotFoundException('邮箱或密码错误');
    }

    if (!employee.passwordHash) {
      throw new BadRequestException('请通过邀请链接设置密码');
    }

    // 验证密码
    const isValid = await this.verifyPassword(dto.password, employee.passwordHash);
    if (!isValid) {
      throw new BadRequestException('邮箱或密码错误');
    }

    if (employee.status === EmployeeStatus.TERMINATED) {
      throw new BadRequestException('账户已被终止');
    }

    if (employee.status === EmployeeStatus.SUSPENDED) {
      throw new BadRequestException('账户已被暂停');
    }

    const mfaEnabled = !!employee.mfaEnabled;
    const requireMfa = await this.systemSettingService.getBool(SETTING_REQUIRE_MFA, false);

    // 未绑定且未强制：直接签发 JWT（向后兼容，行为不变）
    if (!mfaEnabled && !requireMfa) {
      const token = this.generateToken(employee);
      this.logger.log(`Employee ${employee.name} logged in`);
      return {
        employee: this.toLoginEmployee(employee),
        token,
      };
    }

    // 需要二次验证：生成一次性 mfaToken
    const purpose: 'login' | 'bind' = mfaEnabled ? 'login' : 'bind';
    const mfaToken = crypto.randomBytes(32).toString('hex');
    const payload: { employeeId: string; purpose: 'login' | 'bind'; pendingSecret?: string } = {
      employeeId: employee.id,
      purpose,
    };

    const response: MfaRequiredResponse = {
      requiresMfa: true,
      mfaToken,
      employee: this.toLoginEmployee(employee),
    };

    if (purpose === 'bind') {
      // 强制绑定：登录时生成待确认 secret + 二维码，由 loginMfa 确认后落库。
      const pendingSecret = generateTotpSecret();
      payload.pendingSecret = pendingSecret;
      response.requiresMfaBinding = true;
      response.secret = pendingSecret;
      response.otpauthUrl = buildOtpauthUrl(pendingSecret, employee.email || employee.id, MFA_ISSUER);
    }

    await this.redisService.set(`auth:mfa:${mfaToken}`, JSON.stringify(payload), MFA_TOKEN_TTL_SECONDS);

    return response;
  }

  /**
   * 员工登录（两步协议第二步）：校验 6 位 TOTP 码，成功签发最终 JWT。
   *
   * - 锁定中：423 + 剩余秒数。
   * - purpose=login：校验 code → 成功签发 JWT 并清零。
   * - purpose=bind：校验 code → 落库 mfaSecret+mfaEnabled=true → 签发 JWT 并清零。
   * - 失败：递增计数（前 3 次免费），第 4 次起锁定 (次数-3) 分钟。
   */
  async loginMfa(dto: LoginMfaDto): Promise<AuthResponse> {
    const mfaToken = String(dto?.mfaToken || '').trim();
    const code = String(dto?.code || '').trim();
    if (!mfaToken) {
      throw new BadRequestException('mfaToken 缺失');
    }
    if (!code) {
      throw new BadRequestException('验证码缺失');
    }

    const raw = await this.redisService.get(`auth:mfa:${mfaToken}`);
    if (!raw) {
      throw new BadRequestException('验证已过期，请重新登录');
    }

    let payload: { employeeId: string; purpose: 'login' | 'bind'; pendingSecret?: string };
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new BadRequestException('验证已过期，请重新登录');
    }

    const employee = await this.employeeModel
      .findOne({ id: payload.employeeId, type: EmployeeType.HUMAN })
      .exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }

    // 锁定检查
    const lockRemaining = await this.getMfaLockRemaining(employee.id);
    if (lockRemaining > 0) {
      throw new HttpException(
        { message: `尝试次数过多，请 ${lockRemaining} 秒后重试`, retryAfterSeconds: lockRemaining },
        HTTP_STATUS_LOCKED,
      );
    }

    const secret = payload.purpose === 'bind' ? payload.pendingSecret : employee.mfaSecret;
    const valid = secret ? verifyTotp(secret, code, { window: 1 }) : false;

    if (!valid) {
      const failCount = await this.recordMfaFailure(employee.id);
      if (failCount > MFA_FREE_ATTEMPTS) {
        const lockSeconds = (failCount - MFA_FREE_ATTEMPTS) * 60;
        await this.redisService.set(
          `auth:mfa:lock:${employee.id}`,
          String(Date.now() + lockSeconds * 1000),
          lockSeconds,
        );
        throw new HttpException(
          { message: `验证码错误次数过多，请 ${lockSeconds} 秒后重试`, retryAfterSeconds: lockSeconds },
          HTTP_STATUS_LOCKED,
        );
      }
      const remaining = MFA_FREE_ATTEMPTS - failCount;
      throw new BadRequestException(`验证码错误，剩余 ${remaining} 次机会`);
    }

    // 校验成功：用后即焚 + 清零失败计数与锁定
    await this.redisService.getdel(`auth:mfa:${mfaToken}`);
    await this.clearMfaFailure(employee.id);

    // 强制绑定：确认后落库
    if (payload.purpose === 'bind' && !employee.mfaEnabled && payload.pendingSecret) {
      employee.mfaSecret = payload.pendingSecret;
      employee.mfaEnabled = true;
      await employee.save();
    }

    const token = this.generateToken(employee);
    this.logger.log(`Employee ${employee.name} logged in (MFA)`);
    return {
      employee: this.toLoginEmployee(employee),
      token,
    };
  }

  /** 生成绑定二维码（个人中心，JWT 鉴权）。pending secret 存 Redis，TTL 10 分钟。 */
  async generateMfa(employeeId: string): Promise<MfaGenerateResponse> {
    const employee = await this.employeeModel
      .findOne({ id: employeeId, type: EmployeeType.HUMAN })
      .exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }
    if (employee.mfaEnabled) {
      throw new BadRequestException('二次验证已开启');
    }

    const secret = generateTotpSecret();
    const otpauthUrl = buildOtpauthUrl(secret, employee.email || employee.id, MFA_ISSUER);
    await this.redisService.set(`auth:mfa:pending:${employeeId}`, secret, MFA_PENDING_TTL_SECONDS);
    return { secret, otpauthUrl };
  }

  /** 确认绑定（个人中心，JWT 鉴权）。校验 pending secret 对应的 TOTP 码。 */
  async confirmMfa(employeeId: string, code: string): Promise<{ mfaEnabled: boolean }> {
    const employee = await this.employeeModel
      .findOne({ id: employeeId, type: EmployeeType.HUMAN })
      .exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }
    if (employee.mfaEnabled) {
      throw new BadRequestException('二次验证已开启');
    }

    const pendingKey = `auth:mfa:pending:${employeeId}`;
    const pendingSecret = await this.redisService.get(pendingKey);
    if (!pendingSecret) {
      throw new BadRequestException('绑定会话已过期，请重新生成二维码');
    }
    if (!verifyTotp(pendingSecret, code, { window: 1 })) {
      throw new BadRequestException('验证码错误');
    }

    employee.mfaSecret = pendingSecret;
    employee.mfaEnabled = true;
    await employee.save();
    await this.redisService.del(pendingKey);

    return { mfaEnabled: true };
  }

  /** 解绑二次验证（需再次校验登录密码）。 */
  async disableMfa(employeeId: string, password: string): Promise<{ mfaEnabled: boolean }> {
    const employee = await this.employeeModel
      .findOne({ id: employeeId, type: EmployeeType.HUMAN })
      .exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }
    if (!employee.passwordHash) {
      throw new BadRequestException('请先设置密码');
    }

    const valid = await this.verifyPassword(password, employee.passwordHash);
    if (!valid) {
      throw new BadRequestException('密码错误');
    }

    employee.mfaSecret = undefined;
    employee.mfaEnabled = false;
    await employee.save();
    await this.redisService.del(`auth:mfa:pending:${employeeId}`);

    return { mfaEnabled: false };
  }

  /**
   * 验证Token
   */
  async verifyToken(token: string): Promise<EmployeeDocument | null> {
    try {
      const decoded = verifyToken(token, this.jwtSecret) as { employeeId: string };
      if (!decoded) return null;
      const employee = await this.employeeModel.findOne({ id: decoded.employeeId }).exec();
      return employee;
    } catch (error) {
      return null;
    }
  }

  /**
   * 从Token获取员工信息
   */
  async getEmployeeFromToken(token: string): Promise<{
    id: string;
    name: string;
    email: string;
    type: string;
    role: string;
  } | null> {
    const decoded = verifyToken(token, this.jwtSecret) as { employeeId: string; email: string } | null;
    if (!decoded) return null;

    return {
      id: decoded.employeeId,
      name: '',
      email: decoded.email,
      type: EmployeeType.HUMAN,
      role: '',
    };
  }

  /** 从 token 解析并加载完整员工画像（含 passwordSet / tier），用于 me / verify。 */
  async getProfileFromToken(token: string): Promise<{
    id: string;
    name: string;
    email: string;
    type: string;
    role: string;
    tier: string;
    passwordSet: boolean;
  } | null> {
    const decoded = verifyToken(token, this.jwtSecret) as { employeeId: string; email: string } | null;
    if (!decoded) return null;

    const employee = await this.employeeModel.findOne({ id: decoded.employeeId }).lean().exec();
    if (!employee) return null;

    return this.toProfile(employee);
  }

  /** 通过邀请链接登录：校验邀请 → 找/建员工（不设密码）→ 签发 JWT。 */
  async loginViaInvitation(code: string, linkToken: string): Promise<{
    token: string;
    employee: {
      id: string;
      name: string;
      email: string;
      type: string;
      role: string;
      tier: string;
      passwordSet: boolean;
    };
    needsPassword: boolean;
  }> {
    const validation = await this.invitationService.validateInvitation(code, linkToken);
    if (!validation.valid || !validation.invitation) {
      throw new BadRequestException(validation.error || '邀请链接无效');
    }
    const invitation = validation.invitation;

    const email = String(invitation.email || '').trim().toLowerCase();
    let employee = email
      ? await this.employeeModel.findOne({ email, type: EmployeeType.HUMAN }).exec()
      : invitation.employeeId
        ? await this.employeeModel.findOne({ id: invitation.employeeId, type: EmployeeType.HUMAN }).exec()
        : null;

    if (!employee) {
      // 独立邀请：首次进入时创建员工（未设密码），接受邀请 = 设置密码。
      employee = await this.employeeModel.create({
        id: uuidv4(),
        type: EmployeeType.HUMAN,
        name: invitation.name || email,
        email: email || undefined,
        tier: (invitation.tier as AgentRoleTier) || 'employee',
        departmentId: invitation.departmentId,
        positionId: invitation.positionId,
        joinDate: new Date(),
        status: EmployeeStatus.ACTIVE,
        shares: 0,
        stockOptions: 0,
        salary: 0,
        capabilities: [],
        permissions: [],
        toolAccess: [],
        performance: {
          overallScore: 0,
          taskCompletionRate: 0,
          codeQuality: 0,
          collaboration: 0,
          innovation: 0,
          efficiency: 0,
          totalEvaluations: 0,
        },
        statistics: {
          totalTasks: 0,
          completedTasks: 0,
          totalTokens: 0,
          totalCost: 0,
          meetingsAttended: 0,
          meetingsHosted: 0,
        },
        meetingPreferences: { autoJoin: true, notifications: true, preferredMeetingTypes: [] },
      });

      await this.invitationService.linkEmployee(invitation.id, employee.id);

      // REQ-0196：独立邀请首次建员工，同步创建专属助理（isActive=false），best-effort。
      await this.employeeService.provisionOnboarding(employee.id).catch((error) => {
        this.logger.warn(
          `Onboarding provisioning failed for ${employee.id}: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      });
    }

    const token = this.generateToken(employee as EmployeeDocument);
    return {
      token,
      employee: this.toProfile(employee),
      needsPassword: !employee.passwordHash,
    };
  }

  /** 首次设置密码（邀请接受 = 设置密码），设置成功后标记邀请 accepted。 */
  async setInitialPassword(employeeId: string, password: string): Promise<{
    id: string;
    name: string;
    email: string;
    type: string;
    role: string;
    tier: string;
    passwordSet: boolean;
  }> {
    const employee = await this.employeeModel.findOne({ id: employeeId }).exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }
    if (employee.passwordHash) {
      throw new BadRequestException('密码已设置，请使用修改密码');
    }

    const normalizedPassword = String(password || '');
    const strengthError = getPasswordStrengthError(normalizedPassword);
    if (strengthError) {
      throw new BadRequestException(strengthError);
    }

    employee.passwordHash = await this.hashPassword(normalizedPassword);
    await employee.save();

    await this.invitationService.markAcceptedByEmployee(employeeId, employee.email);

    // REQ-0196：接受邀请（首次设密码）后启用专属助理。
    await this.employeeService.activateExclusiveAssistant(employeeId).catch((error) => {
      this.logger.warn(
        `Activate exclusive assistant failed for ${employeeId}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    });

    this.logger.log(`Initial password set for employee ${employeeId}`);
    return this.toProfile(employee);
  }

  /** 生成密码重置链接（管理员在员工列表触发）。返回重置 token。 */
  async requestPasswordReset(employeeId: string): Promise<{ token: string }> {
    const employee = await this.employeeModel
      .findOne({ id: employeeId, type: EmployeeType.HUMAN })
      .exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }
    if (!employee.email) {
      throw new BadRequestException('员工未设置邮箱，无法重置密码');
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 小时有效

    await this.passwordResetModel.create({
      id: uuidv4(),
      employeeId,
      email: employee.email.toLowerCase(),
      token,
      expiresAt,
    });

    this.logger.log(`Password reset requested for employee ${employeeId}`);
    return { token };
  }

  /** 通过重置 token 设置新密码。 */
  async resetPasswordViaToken(token: string, newPassword: string): Promise<void> {
    const reset = await this.passwordResetModel.findOne({ token }).exec();
    if (!reset) {
      throw new BadRequestException('重置链接无效');
    }
    if (reset.usedAt) {
      throw new BadRequestException('重置链接已被使用');
    }
    if (new Date() > reset.expiresAt) {
      throw new BadRequestException('重置链接已过期');
    }

    const strengthError = getPasswordStrengthError(newPassword);
    if (strengthError) {
      throw new BadRequestException(strengthError);
    }

    const employee = await this.employeeModel.findOne({ id: reset.employeeId }).exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }

    employee.passwordHash = await this.hashPassword(newPassword);
    await employee.save();

    reset.usedAt = new Date();
    await reset.save();

    this.logger.log(`Password reset for employee ${reset.employeeId}`);
  }

  private toProfile(employee: {
    id: string;
    name?: string;
    email?: string;
    type: EmployeeType;
    role?: string;
    tier?: string;
    passwordHash?: string;
    mfaEnabled?: boolean;
  }): {
    id: string;
    name: string;
    email: string;
    type: string;
    role: string;
    tier: string;
    passwordSet: boolean;
    mfaEnabled: boolean;
  } {
    return {
      id: employee.id,
      name: employee.name || '',
      email: employee.email || '',
      type: employee.type,
      role: String(employee.role || ''),
      tier: employee.tier || 'employee',
      passwordSet: !!employee.passwordHash,
      mfaEnabled: !!employee.mfaEnabled,
    };
  }

  /** 登录响应中的员工画像。 */
  private toLoginEmployee(employee: {
    id: string;
    name?: string;
    email?: string;
    type: EmployeeType;
    role?: string;
    mfaEnabled?: boolean;
  }): LoginEmployee {
    return {
      id: employee.id,
      name: employee.name || '',
      email: employee.email || '',
      type: employee.type,
      role: String(employee.role || ''),
      mfaEnabled: !!employee.mfaEnabled,
    };
  }

  /** 读取 MFA 锁定剩余秒数（0 表示未锁定）。 */
  private async getMfaLockRemaining(employeeId: string): Promise<number> {
    const raw = await this.redisService.get(`auth:mfa:lock:${employeeId}`);
    if (!raw) {
      return 0;
    }
    const deadline = Number(raw);
    if (!Number.isFinite(deadline)) {
      return 0;
    }
    const remaining = Math.ceil((deadline - Date.now()) / 1000);
    return remaining > 0 ? remaining : 0;
  }

  /** 记录一次 MFA 校验失败，返回累计失败次数。 */
  private async recordMfaFailure(employeeId: string): Promise<number> {
    const failKey = `auth:mfa:fail:${employeeId}`;
    const count = await this.redisService.incr(failKey);
    if (count === 1) {
      await this.redisService.expire(failKey, MFA_FAIL_TTL_SECONDS);
    }
    return count;
  }

  /** 清零失败计数与锁定。 */
  private async clearMfaFailure(employeeId: string): Promise<void> {
    await this.redisService.del(`auth:mfa:fail:${employeeId}`);
    await this.redisService.del(`auth:mfa:lock:${employeeId}`);
  }

  /**
   * 刷新Token
   */
  async refreshToken(oldToken: string): Promise<string> {
    const decoded = verifyToken(oldToken, this.jwtSecret) as any;
    if (!decoded) {
      throw new BadRequestException('无效的Token');
    }
    return this.generateTokenFromData(decoded);
  }

  private generateTokenFromData(data: any): string {
    return createToken({
      employeeId: data.employeeId,
      email: data.email,
    }, this.jwtSecret, this.jwtExpiresIn);
  }

  /**
   * 修改密码
   */
  async changePassword(
    employeeId: string, 
    oldPassword: string, 
    newPassword: string
  ): Promise<void> {
    const employee = await this.employeeModel.findOne({ id: employeeId }).exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }

    const strengthError = getPasswordStrengthError(newPassword);
    if (strengthError) {
      throw new BadRequestException(strengthError);
    }

    if (employee.passwordHash) {
      // 验证旧密码
      const isValid = await this.verifyPassword(oldPassword, employee.passwordHash);
      if (!isValid) {
        throw new BadRequestException('原密码错误');
      }
    }

    employee.passwordHash = await this.hashPassword(newPassword);
    await employee.save();

    this.logger.log(`Password changed for employee ${employeeId}`);
  }

  /**
   * 重置密码（通过邀请）
   */
  async resetPasswordViaInvite(
    code: string,
    linkToken: string,
    newPassword: string
  ): Promise<void> {
    const employee = await this.employeeModel.findOne({
      email: (await this.invitationService.getByCode(code))?.email,
    }).exec();

    if (!employee) {
      throw new NotFoundException('员工不存在');
    }

    employee.passwordHash = await this.hashPassword(newPassword);
    await employee.save();

    this.logger.log(`Password reset for employee ${employee.id}`);
  }

  async generateFeishuBindToken(employeeId: string): Promise<FeishuBindTokenResponse> {
    const normalizedEmployeeId = String(employeeId || '').trim();
    if (!normalizedEmployeeId) {
      throw new BadRequestException('employeeId is required');
    }

    const employee = await this.employeeModel
      .findOne({
        id: normalizedEmployeeId,
        type: EmployeeType.HUMAN,
      })
      .select({ id: 1 })
      .exec();
    if (!employee) {
      throw new NotFoundException('员工不存在');
    }

    const rateLimitKey = `channel:feishu-bind:limit:${normalizedEmployeeId}`;
    const currentCount = await this.redisService.incr(rateLimitKey);
    if (currentCount === 1) {
      await this.redisService.expire(rateLimitKey, this.feishuBindTokenRateLimitWindowSeconds);
    }
    if (currentCount > this.feishuBindTokenRateLimitMax) {
      throw new HttpException('请求过于频繁，请稍后重试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const token = crypto.randomBytes(16).toString('hex');
    const redisKey = `channel:feishu-bind:${token}`;
    await this.redisService.set(redisKey, normalizedEmployeeId, this.feishuBindTokenTtlSeconds);

    return {
      token,
      expiresIn: this.feishuBindTokenTtlSeconds,
      command: `/bind token:${token}`,
    };
  }

  async generateLifeScriptRedirectToken(employeeId: string): Promise<RedirectTokenResponse> {
    const normalizedEmployeeId = String(employeeId || '').trim();
    if (!normalizedEmployeeId) {
      throw new BadRequestException('employeeId is required');
    }

    const employee = await this.employeeModel
      .findOne({
        id: normalizedEmployeeId,
        type: EmployeeType.HUMAN,
      })
      .select({ id: 1, email: 1, name: 1, role: 1 })
      .lean()
      .exec();

    if (!employee) {
      throw new NotFoundException('员工不存在');
    }

    const rateLimitKey = `redirect:rate:${normalizedEmployeeId}`;
    const currentCount = await this.redisService.incr(rateLimitKey);
    if (currentCount === 1) {
      await this.redisService.expire(rateLimitKey, this.lifeScriptRedirectTokenRateLimitWindowSeconds);
    }
    if (currentCount > this.lifeScriptRedirectTokenRateLimitMax) {
      throw new HttpException('请求过于频繁，请稍后重试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const redirectToken = crypto.randomBytes(32).toString('hex');
    const redisKey = `redirect:life-script:${redirectToken}`;
    const payload = {
      employeeId: normalizedEmployeeId,
      email: String(employee.email || ''),
      name: String(employee.name || ''),
      role: String(employee.role || ''),
      issuedAt: Date.now(),
    };

    await this.redisService.set(
      redisKey,
      JSON.stringify(payload),
      this.lifeScriptRedirectTokenTtlSeconds,
    );

    return {
      redirectToken,
      expiresIn: this.lifeScriptRedirectTokenTtlSeconds,
    };
  }

  async generateGenericRedirectToken(employeeId: string): Promise<RedirectTokenResponse> {
    const normalizedEmployeeId = String(employeeId || '').trim();
    if (!normalizedEmployeeId) {
      throw new BadRequestException('employeeId is required');
    }

    const employee = await this.employeeModel
      .findOne({ id: normalizedEmployeeId, type: EmployeeType.HUMAN })
      .select({ id: 1, email: 1, name: 1, role: 1 })
      .lean()
      .exec();

    if (!employee) {
      throw new NotFoundException('员工不存在');
    }

    const rateLimitKey = `redirect:rate:generic:${normalizedEmployeeId}`;
    const currentCount = await this.redisService.incr(rateLimitKey);
    if (currentCount === 1) {
      await this.redisService.expire(rateLimitKey, this.lifeScriptRedirectTokenRateLimitWindowSeconds);
    }
    if (currentCount > this.lifeScriptRedirectTokenRateLimitMax) {
      throw new HttpException('请求过于频繁，请稍后重试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const redirectToken = crypto.randomBytes(32).toString('hex');
    const redisKey = `redirect:generic:${redirectToken}`;
    const payload = {
      employeeId: normalizedEmployeeId,
      email: String(employee.email || ''),
      name: String(employee.name || ''),
      role: String(employee.role || ''),
      issuedAt: Date.now(),
    };

    await this.redisService.set(redisKey, JSON.stringify(payload), this.lifeScriptRedirectTokenTtlSeconds);

    return { redirectToken, expiresIn: this.lifeScriptRedirectTokenTtlSeconds };
  }

  // ===== 私有方法 =====

  private generateToken(employee: EmployeeDocument): string {
    return createToken(
      { 
        employeeId: employee.id,
        email: employee.email,
      },
      this.jwtSecret,
      this.jwtExpiresIn
    );
  }

  private hashPassword(password: string): string {
    return hashPasswordValue(password);
  }

  private verifyPassword(password: string, storedHash: string): boolean {
    return verifyPasswordValue(password, storedHash);
  }
}
