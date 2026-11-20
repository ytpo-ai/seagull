import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type WorkItemDocument = WorkItem & Document;

export type WorkItemType = 'requirement' | 'task';

export type WorkItemStatus =
  | 'pending' // 待处理（需求与任务统一：待执行 / 待规划）
  | 'in-progress' // 执行中（已交给 bot，bot 正在执行）
  | 'bot-completed' // bot 执行完成，待人工处理/提交审核
  | 'awaiting-review' // 待验收（已提交审核）
  | 'done' // 终态：验收完成（accepted/rejected）；需求全部子任务 done
  | 'cancelled'; // 终态：软删除（保留历史，默认列表隐藏）

/** done 态的子结果：验收通过 / 驳回（两者均为完成，ENUMS_AND_STATES.md §12）。 */
export type WorkItemResolution = 'accepted' | 'rejected';

export type WorkItemAction =
  | 'created'
  | 'claimed'
  | 'assigned'
  | 'handoff'
  | 'submitted'
  | 'bot-completed'
  | 'accepted'
  | 'rejected'
  | 'continued'
  | 'blocked'
  | 'unblocked'
  | 'cancelled'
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

  /** 驳回 / 阻塞等动作的理由（可选，历史可读） */
  @Prop()
  reason?: string;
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
      'in-progress',
      'bot-completed',
      'awaiting-review',
      'done',
      'cancelled',
    ],
    index: true,
  })
  status: WorkItemStatus;

  /** 阻塞标志（方案 A）：叠加在 status 之上，卡片原地标红；status 保留进度 */
  @Prop({ default: false })
  isBlocked: boolean;

  /** 阻塞原因（isBlocked=true 时有效） */
  @Prop()
  blockReason?: string;

  /** done 态的子结果：accepted / rejected（仅在 status=done 时有效）。 */
  @Prop({ enum: ['accepted', 'rejected'] })
  resolution?: WorkItemResolution;

  /** 当前执行者（task=agent Bot，requirement=规划席位；无主 = 未领取） */
  @Prop({ index: true })
  executorId?: string | null;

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

  /** 负责人（人类员工，负责 + 验收；D-028：完成 = 被负责人接受） */
  @Prop()
  assignee?: string;

  /** 归属项目（team scope） */
  @Prop({ index: true })
  projectId?: string;

  /** 优先级：low / medium / high */
  @Prop({ enum: ['low', 'medium', 'high'] })
  priority?: string;

  /** 截止时间（ISO） */
  @Prop()
  dueAt?: string;

  /** 标签 */
  @Prop({ type: [String], default: [] })
  tags?: string[];

  /** 关联的 skill ID 列表（从 agent_skills 集合引用） */
  @Prop({ type: [String], default: [] })
  skills?: string[];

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
