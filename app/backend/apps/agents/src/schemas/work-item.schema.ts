import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type WorkItemDocument = WorkItem & Document;

export type WorkItemType = 'requirement' | 'task';

export type WorkItemStatus =
  | 'pending' // 需求：待规划；任务：待执行
  | 'planning' // 需求：规划中
  | 'planned' // 需求：已规划，拆出任务
  | 'in-progress' // 任务：执行中
  | 'awaiting-review' // 任务：待验收
  | 'accepted' // 任务：验收通过（完成）
  | 'rejected' // 任务：验收驳回
  | 'blocked' // 阻塞
  | 'done'; // 需求：全部子任务 accepted（终态）

export type WorkItemAction =
  | 'created'
  | 'claimed'
  | 'assigned'
  | 'handoff'
  | 'planned'
  | 'submitted'
  | 'accepted'
  | 'rejected'
  | 'blocked'
  | 'unblocked'
  | 'stalled-reassign';

export class WorkItemHistoryEntry {
  @Prop({ required: true })
  from: string;

  @Prop({ required: true })
  to: string;

  @Prop({ required: true })
  action: WorkItemAction;

  @Prop({ required: true })
  at: string;
}

/**
 * 工作队列条目（WORK_QUEUE.MD §3）：一个队列、两种条目（requirement / task），
 * 承载多 agent 协作的「义务传递」。完成 = 验收人接受（D-028），非 agent 自报完成。
 */
@Schema({ timestamps: true, collection: 'work_items' })
export class WorkItem {
  @Prop({ required: true, unique: true })
  id: string;

  @Prop({ required: true, enum: ['requirement', 'task'], index: true })
  type: WorkItemType;

  /** task 指向所属 requirement（父子关系） */
  @Prop({ index: true })
  parentId?: string;

  @Prop({ required: true })
  title: string;

  @Prop({ default: '' })
  description: string;

  @Prop({
    required: true,
    enum: [
      'pending',
      'planning',
      'planned',
      'in-progress',
      'awaiting-review',
      'accepted',
      'rejected',
      'blocked',
      'done',
    ],
    index: true,
  })
  status: WorkItemStatus;

  /** 当前负责的 agent seat 或 human（无主 = 未领取） */
  @Prop({ index: true })
  owner?: string | null;

  /** 义务交接/状态历史（谁→谁、动作、时间），可追溯 */
  @Prop({ type: [WorkItemHistoryEntry], default: [] })
  history: WorkItemHistoryEntry[];

  /** 定时唤醒 */
  @Prop()
  wakeAt?: string;

  /** 事件唤醒（如某任务完成、某阻塞解除） */
  @Prop()
  wakeEvent?: string;

  /** 需求规划后的计划引用 */
  @Prop()
  planId?: string;

  /** 验收人（D-028：完成 = 被验收人接受） */
  @Prop()
  acceptedBy?: string;

  /** 归属项目（team scope） */
  @Prop({ index: true })
  projectId?: string;

  /** claim 租约（对齐 tirith/agent-queue）：领取成功后授予，过期未推进则回收 */
  @Prop()
  leaseExpiresAt?: Date;

  @Prop()
  leaseTtlSecs?: number;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const WorkItemSchema = SchemaFactory.createForClass(WorkItem);

// 队列查询：按项目 + 状态 + 类型
WorkItemSchema.index({ projectId: 1, type: 1, status: 1 });
// owner 停滞扫描
WorkItemSchema.index({ status: 1, updatedAt: 1 });
// 父子关系
WorkItemSchema.index({ parentId: 1, status: 1 });
