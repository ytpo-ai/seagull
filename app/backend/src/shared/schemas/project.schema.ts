import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type ProjectDocument = Project & Document;

@Schema({ timestamps: true, collection: 'projects' })
export class Project {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true })
  name: string;

  /** 项目目录名 / URL 标识（name 自动生成 + 手动覆盖；中文名 slugify 为空时留空）。 */
  @Prop()
  slug?: string;

  @Prop()
  description?: string;

  /** 绑定的本地目录路径 */
  @Prop()
  localDirectory?: string;

  /** 项目管理员 Employee ID 列表（成员内管理员子集）。 */
  @Prop({ type: [String], default: [] })
  adminIds: string[];

  /** 项目成员 Employee ID 列表（含管理员，REQ-0165）。 */
  @Prop({ type: [String], default: [] })
  memberIds: string[];

  /** plan 编号计数器（PLAN-<NNNN>），已用最大编号（PLAN-0294 / REQ-0222）。 */
  @Prop({ default: 0 })
  planSeq: number;

  /** requirement 编号计数器（REQ-<NNNN>），已用最大编号（PLAN-0294 / REQ-0222）。 */
  @Prop({ default: 0 })
  reqSeq: number;

  /** task 编号计数器（<slug>-<字母><数字>），已用最大编号（REQ-0255 / PLAN-0304）。 */
  @Prop({ default: 0 })
  taskSeq: number;

  @Prop({ default: true })
  isActive: boolean;

  /**
   * 项目 bot 认证根密钥（REQ-0239）：`sk-proj-` 前缀随机串，用于派生项目 bot 会话 token。
   * `select: false` —— 普通项目查询/列表不回显；只有显式 `select('+botAuthKey')` 的内部取 key 链路可见。
   */
  @Prop({ select: false })
  botAuthKey?: string;

  /** 外部链接地址 */
  @Prop()
  externalLink?: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const ProjectSchema = SchemaFactory.createForClass(Project);

// 索引
ProjectSchema.index({ name: 1 });
ProjectSchema.index({ slug: 1 }, { unique: true, sparse: true });
ProjectSchema.index({ adminIds: 1 });
ProjectSchema.index({ memberIds: 1 });
ProjectSchema.index({ isActive: 1 });
ProjectSchema.index({ adminIds: 1, isActive: 1 });
ProjectSchema.index({ memberIds: 1, isActive: 1 });
