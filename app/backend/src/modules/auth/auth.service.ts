import { Injectable, Logger, NotFoundException, BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Employee, EmployeeDocument, EmployeeType, EmployeeStatus } from '../../shared/schemas/employee.schema';
import { PasswordReset, PasswordResetDocument } from '../../shared/schemas/password-reset.schema';
import { InvitationService } from '../invitations/invitation.service';
import { AgentRoleTier } from '../../shared/role-tier';
import { v4 as uuidv4 } from 'uuid';
import * as crypto from 'crypto';
import { RedisService } from '@libs/infra';
import {
  hashPassword as hashPasswordValue,
  verifyPassword as verifyPasswordValue,
  getPasswordStrengthError,
} from '../../shared/utils/password.util';

function createToken(payload: any, secret: string, expiresIn: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadStr = Buffer.from(JSON.stringify({
    ...payload,
    exp: Date.now() + (expiresIn === '7d' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000)
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(`${header}.${payloadStr}`).digest('base64url');
  return `${header}.${payloadStr}.${signature}`;
}

function verifyToken(token: string, secret: string): any | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const expectedSig = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
    if (signature !== expectedSig) return null;
    const payloadObj = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (payloadObj.exp < Date.now()) return null;
    return payloadObj;
  } catch {
    return null;
  }
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface AuthResponse {
  employee: {
    id: string;
    name: string;
    email: string;
    type: string;
    role: string;
  };
  token: string;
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
  private readonly jwtSecret = process.env.JWT_SECRET || 'your-secret-key';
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
    private readonly redisService: RedisService,
  ) {}

  /**
   * 员工登录
   */
  async login(dto: LoginDto): Promise<AuthResponse> {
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

    // 生成Token
    const token = this.generateToken(employee);

    this.logger.log(`Employee ${employee.name} logged in`);

    return {
      employee: {
        id: employee.id,
        name: employee.name || '',
        email: employee.email || '',
        type: employee.type,
        role: employee.role,
      },
      token,
    };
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
  }): {
    id: string;
    name: string;
    email: string;
    type: string;
    role: string;
    tier: string;
    passwordSet: boolean;
  } {
    return {
      id: employee.id,
      name: employee.name || '',
      email: employee.email || '',
      type: employee.type,
      role: String(employee.role || ''),
      tier: employee.tier || 'employee',
      passwordSet: !!employee.passwordHash,
    };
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
