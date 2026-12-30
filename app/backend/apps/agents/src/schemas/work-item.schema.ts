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
  | 'run'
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

/** 状态流转触发源（REQ-0256 审计四要素）：人接口 / bot MCP / 系统自动。 */
export type WorkItemHistorySource = 'human-api' | 'bot-mcp' | 'system';

/** 触发人类型（REQ-0256）：人 / bot / 系统。 */
export type WorkItemActorType = 'human' | 'bot' | 'system';

export class WorkItemHistoryEntry {
  @Prop({ required: true })
  action: WorkItemAction;

  @Prop({ required: true })
  at: string;

  /** 触发源：human-api（人接口）/ bot-mcp（bot MCP 自报）/ system（系统自动） */
  @Prop({ required: true, enum: ['human-api', 'bot-mcp', 'system'] })
  source: WorkItemHistorySource;

  /** 触发人类型：human / bot / system */
  @Prop({ required: true, enum: ['human', 'bot', 'system'] })
  actorType: WorkItemActorType;

  /** 触发人 / bot ID（system 触发时为空字符串） */
  @Prop({ default: '' })
  actorId: string;

  /** 流转备注（bot-completed 时 = 任务完结证明；其余动作可为空） */
  @Prop({ default: '' })
  note: string;

  /** 驳回 / 阻塞等动作的理由（可选，历史可读；兼容旧字段，已归一为 note） */
  @Prop()
  reason?: string;

  /**
   * 该次操作后的条目状态（REQ-0263，操作后状态）。
   * 旧数据无此字段；读取方需兼容缺失情况。
   */
  @Prop({
    enum: [
      'pending',
      'in-progress',
      'bot-completed',
      'awaiting-review',
      'done',
      'cancelled',
    ],
  })
  status?: WorkItemStatus;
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

  /** 人类可读编号（仅 task，REQ-0255）：`<项目slug>-<1位字母><4位数字>`；requirement 不编号。 */
  @Prop()
  number?: string;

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

  /** sweepStalled 已自动重派次数（S2 兜底重试上限，见 REQ-0275）。 */
  @Prop({ default: 0 })
  autoRetryCount?: number;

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

  /** 任务分组标识：同组任务串行执行（开发任务填 planNo，如 PLAN-0306；兼容非开发任务分组）。 */
  @Prop({ index: true })
  groupSlug?: string;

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
// 任务人类可读编号唯一（稀疏：requirement 无 number，REQ-0255）
WorkItemSchema.index({ number: 1 }, { unique: true, sparse: true });
// 分组串行：同 groupSlug 内 in-progress 串行扫描（REQ-0260）
WorkItemSchema.index({ groupSlug: 1, status: 1 });
