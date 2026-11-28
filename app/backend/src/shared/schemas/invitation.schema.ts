import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { AGENT_ROLE_TIERS, AgentRoleTier } from '../role-tier';

export type InvitationDocument = Invitation & Document;

export enum InvitationStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

@Schema({ timestamps: true, collection: 'u_invitations' })
export class Invitation {
  @Prop({ required: true, unique: true })
  id: string;

  // 邀请码（≥10 位随机，唯一）
  @Prop({ required: true, unique: true })
  code: string;

  // 邀请人
  @Prop({ required: true })
  invitedBy: string;           // 邀请人 employeeId

  @Prop({ required: true })
  invitedByName: string;       // 邀请人名称

  // 被邀请人信息
  @Prop()
  email?: string;             // 被邀请人邮箱

  @Prop()
  name?: string;              // 被邀请人姓名/用户名

  // 被邀请人层级（管理员 / 普通成员），替代历史 role
  @Prop({ enum: AGENT_ROLE_TIERS, default: 'employee' })
  tier: AgentRoleTier;

  @Prop({ index: true })
  departmentId?: string;       // 部门ID（引用 Department.id）

  @Prop({ index: true })
  positionId?: string;         // 岗位ID（引用 Position.id）

  @Prop()
  title?: string;             // 职位名称（历史遗留，不再写入）

  @Prop()
  message?: string;           // 邀请附言

  // 关联的员工（创建员工时自动生成的邀请记录会回填）
  @Prop({ index: true })
  employeeId?: string;

  // 邀请链接
  @Prop({ required: true })
  linkToken: string;          // 链接 Token

  @Prop({ required: true })
  expiresAt: Date;           // 过期时间

  @Prop({ enum: InvitationStatus, default: InvitationStatus.PENDING })
  status: InvitationStatus;

  // 使用信息
  @Prop()
  usedAt?: Date;              // 使用时间（设置密码后）

  @Prop()
  usedBy?: string;            // 使用者 employeeId

  // 设置密码（首次登录时）
  @Prop()
  passwordSetAt?: Date;

  // 最大使用次数（默认 1 次）
  @Prop({ default: 1 })
  maxUses: number;

  @Prop({ default: 0 })
  usedCount: number;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const InvitationSchema = SchemaFactory.createForClass(Invitation);

// 索引
InvitationSchema.index({ linkToken: 1 });
InvitationSchema.index({ expiresAt: 1 });
InvitationSchema.index({ status: 1 });
