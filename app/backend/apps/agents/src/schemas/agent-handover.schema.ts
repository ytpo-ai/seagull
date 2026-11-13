import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AgentHandoverDocument = AgentHandover & Document;

export type AgentHandoverReason = 'model-change' | 'role-change';
export type AgentHandoverStatus = 'pending' | 'completed' | 'failed';

/**
 * 岗位交接记录（AGENT_HANDOVER.MD §4 / D-026）。
 * 交接 = 身份资产转移：继承「记忆引用 + 评价元数据」（不搬 Mem0 内容），原 agent 归档（superseded）、记忆冻结只读。
 */
@Schema({ timestamps: true, collection: 'agent_handovers' })
export class AgentHandover {
  @Prop({ required: true, unique: true })
  id: string;

  /** 原 agent（被归档方） */
  @Prop({ required: true, index: true })
  fromAgentId: string;

  /** 新 agent（继承方） */
  @Prop({ required: true, index: true })
  toAgentId: string;

  @Prop({ required: true, enum: ['model-change', 'role-change'] })
  reason: AgentHandoverReason;

  /** 发起人（human / HR） */
  @Prop({ required: true })
  triggeredBy: string;

  @Prop({
    type: Object,
    default: { memoryRefs: [], evaluations: [], skills: [] },
  })
  inherited: {
    /** 继承的记忆引用 ID（指向 Mem0 的记忆 ID） */
    memoryRefs: string[];
    /** 继承的评价元数据（历史评价基线） */
    evaluations: string[];
    /** 继承的 skill 绑定（可选） */
    skills?: string[];
  };

  @Prop({ enum: ['pending', 'completed', 'failed'], default: 'pending', index: true })
  status: AgentHandoverStatus;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;

  @Prop()
  completedAt?: Date;

  @Prop()
  failureReason?: string;
}

export const AgentHandoverSchema = SchemaFactory.createForClass(AgentHandover);

// 交接历史：按 from/to agent + 状态查询
AgentHandoverSchema.index({ fromAgentId: 1, createdAt: -1 });
AgentHandoverSchema.index({ toAgentId: 1, createdAt: -1 });
// 继承关系解析：继承 agent 的「已完成」交接（召回继承合并用）
AgentHandoverSchema.index({ toAgentId: 1, status: 1 });
