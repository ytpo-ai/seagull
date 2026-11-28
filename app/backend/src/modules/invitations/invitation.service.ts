import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Invitation, InvitationDocument, InvitationStatus } from '../../shared/schemas/invitation.schema';
import { v4 as uuidv4 } from 'uuid';
import { AgentRoleTier, normalizeAgentRoleTier } from '../../shared/role-tier';
import { generateInviteCode } from '../../shared/utils/random.util';

export interface CreateInvitationDto {
  invitedBy: string;
  invitedByName: string;
  name?: string;
  email?: string;
  tier?: AgentRoleTier;
  departmentId?: string;
  positionId?: string;
  message?: string;
  expiresInDays?: number;
  maxUses?: number;
  employeeId?: string;
}

@Injectable()
export class InvitationService {
  private readonly logger = new Logger(InvitationService.name);

  constructor(
    @InjectModel(Invitation.name) private invitationModel: Model<InvitationDocument>,
  ) {}

  /**
   * 创建邀请
   */
  async createInvitation(dto: CreateInvitationDto): Promise<Invitation> {
    const code = await this.generateUniqueCode();
    const linkToken = uuidv4();

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (dto.expiresInDays || 7));

    const invitation = new this.invitationModel({
      id: uuidv4(),
      code,
      invitedBy: dto.invitedBy,
      invitedByName: dto.invitedByName,
      name: dto.name,
      email: dto.email ? dto.email.toLowerCase() : undefined,
      tier: normalizeAgentRoleTier(dto.tier) || 'employee',
      departmentId: dto.departmentId,
      positionId: dto.positionId,
      message: dto.message,
      employeeId: dto.employeeId,
      linkToken,
      expiresAt,
      status: InvitationStatus.PENDING,
      maxUses: dto.maxUses || 1,
      usedCount: 0,
    });

    const saved = await invitation.save();
    this.logger.log(`Created invitation: ${code}`);
    return saved;
  }

  /**
   * 获取组织下的所有邀请（按创建时间倒序）
   */
  async getByOrganization(): Promise<Invitation[]> {
    return this.invitationModel.find().sort({ createdAt: -1 }).lean().exec();
  }

  /**
   * 获取邀请统计
   */
  async getStats(): Promise<{
    total: number;
    pending: number;
    accepted: number;
    expired: number;
    cancelled: number;
  }> {
    const [total, pending, accepted, expired, cancelled] = await Promise.all([
      this.invitationModel.countDocuments().exec(),
      this.invitationModel.countDocuments({ status: InvitationStatus.PENDING }).exec(),
      this.invitationModel.countDocuments({ status: InvitationStatus.ACCEPTED }).exec(),
      this.invitationModel.countDocuments({ status: InvitationStatus.EXPIRED }).exec(),
      this.invitationModel.countDocuments({ status: InvitationStatus.CANCELLED }).exec(),
    ]);
    return { total, pending, accepted, expired, cancelled };
  }

  /**
   * 通过邀请码获取邀请
   */
  async getByCode(code: string): Promise<Invitation | null> {
    return this.invitationModel.findOne({ code }).exec();
  }

  /**
   * 通过链接 Token 获取邀请
   */
  async getByLinkToken(linkToken: string): Promise<Invitation | null> {
    return this.invitationModel.findOne({ linkToken }).exec();
  }

  /**
   * 验证邀请（检查是否有效）
   */
  async validateInvitation(code: string, linkToken: string): Promise<{
    valid: boolean;
    invitation?: Invitation;
    error?: string;
  }> {
    const invitation = await this.getByCode(code);

    if (!invitation) {
      return { valid: false, error: '邀请码不存在' };
    }

    if (invitation.linkToken !== linkToken) {
      return { valid: false, error: '邀请链接无效' };
    }

    if (invitation.status !== InvitationStatus.PENDING) {
      return {
        valid: false,
        error: `邀请已${invitation.status === InvitationStatus.ACCEPTED ? '被使用' : '失效'}`,
      };
    }

    if (new Date() > invitation.expiresAt) {
      await this.invitationModel.updateOne(
        { id: invitation.id },
        { status: InvitationStatus.EXPIRED },
      );
      return { valid: false, error: '邀请已过期' };
    }

    if (invitation.usedCount >= invitation.maxUses) {
      return { valid: false, error: '邀请使用次数已用完' };
    }

    return { valid: true, invitation };
  }

  /**
   * 回填邀请关联的员工（独立邀请首次进入时创建员工后调用）。
   */
  async linkEmployee(invitationId: string, employeeId: string): Promise<void> {
    await this.invitationModel.updateOne({ id: invitationId }, { employeeId }).exec();
  }

  /**
   * 标记某员工的待处理邀请为「已接受」（设置密码即接受）。
   */
  async markAcceptedByEmployee(employeeId: string, email?: string): Promise<void> {
    const query: Record<string, unknown> = { status: InvitationStatus.PENDING };
    const or: unknown[] = [];
    if (employeeId) {
      or.push({ employeeId });
    }
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (normalizedEmail) {
      or.push({ email: normalizedEmail });
    }
    if (or.length > 0) {
      query.$or = or;
    } else {
      return;
    }

    await this.invitationModel.updateMany(query, {
      status: InvitationStatus.ACCEPTED,
      usedAt: new Date(),
      usedBy: employeeId,
      passwordSetAt: new Date(),
      $inc: { usedCount: 1 },
    }).exec();
  }

  /**
   * 取消邀请
   */
  async cancelInvitation(invitationId: string): Promise<Invitation | null> {
    const invitation = await this.invitationModel.findOne({ id: invitationId }).exec();
    if (!invitation) return null;

    if (invitation.status !== InvitationStatus.PENDING) {
      throw new BadRequestException('只能取消待处理的邀请');
    }

    await this.invitationModel.updateOne(
      { id: invitationId },
      { status: InvitationStatus.CANCELLED },
    );

    this.logger.log(`Invitation ${invitation.code} cancelled`);
    return invitation;
  }

  /**
   * 重新发送邀请（重置过期时间）
   */
  async resendInvitation(invitationId: string, expiresInDays: number = 7): Promise<Invitation | null> {
    const invitation = await this.invitationModel.findOne({ id: invitationId }).exec();
    if (!invitation) return null;

    if (invitation.status !== InvitationStatus.PENDING) {
      throw new BadRequestException('只能重新发送待处理的邀请');
    }

    invitation.expiresAt = new Date();
    invitation.expiresAt.setDate(invitation.expiresAt.getDate() + expiresInDays);
    invitation.linkToken = uuidv4();
    await invitation.save();

    this.logger.log(`Invitation ${invitation.code} resent, expires at ${invitation.expiresAt}`);
    return invitation;
  }

  /**
   * 生成邀请链接
   */
  getInvitationLink(
    code: string,
    linkToken: string,
    baseUrl: string = process.env.FRONTEND_URL || 'http://localhost:3000',
  ): string {
    return `${baseUrl}/invite/${code}?token=${linkToken}`;
  }

  // ===== 私有方法 =====

  private async generateUniqueCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateInviteCode(16);
      const existing = await this.invitationModel.findOne({ code }).exec();
      if (!existing) {
        return code;
      }
    }
    return generateInviteCode(24);
  }
}
