import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AgentMemoryDocument = AgentMemory & Document;

export type MemoryScopeType = 'self' | 'team' | 'org';
export type MemoryTier = 'core' | 'episodic' | 'semantic';
export type MemoryKind =
  | 'identity'
  | 'commitment'
  | 'decision'
  | 'fact'
  | 'preference'
  | 'lesson'
  | 'artifact'
  | 'meeting_minute';
export type MemoryStatus = 'candidate' | 'active' | 'superseded' | 'archived';
export type MemoryProvenanceSource = 'run' | 'meeting' | 'chat' | 'manual' | 'import';

/**
 * 记忆编排层元数据（真相源方向已按 D-031 修订：外部 Mem0 为内容真相源，本集合只存元数据，不存内容）。
 *
 * 承载 CRITICAL #4 的护栏数据模型：审核态 `status`（candidate→active）+ `provenance` 溯源 + 幂等 `dedupKey`。
 * `memoryRefId` 为外部记忆系统（Mem0）的稳定记忆 ID 引用，M0 阶段先可空，M1 接入后填充。
 */
@Schema({ timestamps: true, collection: 'agent_memories' })
export class AgentMemory {
  @Prop({ required: true, unique: true })
  id: string;

  /** 记忆归属者（self scope 的主键） */
  @Prop({ required: true, index: true })
  agentId: string;

  /** 外部记忆系统（Mem0）的稳定记忆 ID 引用；M0 编排元数据先行可空，M1 填充 */
  @Prop({ index: true })
  memoryRefId?: string;

  @Prop({ required: true, enum: ['self', 'team', 'org'], index: true })
  scopeType: MemoryScopeType;

  /** self → agentId；team → 项目 projectId；org → 'default' */
  @Prop({ required: true })
  scopeId: string;

  @Prop({ required: true, enum: ['core', 'episodic', 'semantic'], index: true })
  tier: MemoryTier;

  @Prop({ required: true })
  kind: MemoryKind;

  /** 评价回流：importance（0-1）+ outcomeScore（-1..+1）+ 访问计数 */
  @Prop({
    type: Object,
    default: { importance: 0, outcomeScore: 0, accessCount: 0, lastAccessedAt: null },
  })
  evaluation: {
    importance: number;
    outcomeScore: number;
    accessCount: number;
    lastAccessedAt?: Date | null;
  };

  /** 溯源：来源 + 引用 + provider */
  @Prop({ type: Object, default: {} })
  provenance: {
    source: MemoryProvenanceSource;
    refId?: string;
    runId?: string;
    messageIds?: string[];
    provider?: string;
  };

  /** 审核态护栏（CRITICAL #4）：candidate→active→superseded/archived */
  @Prop({ enum: ['candidate', 'active', 'superseded', 'archived'], default: 'candidate', index: true })
  status: MemoryStatus;

  @Prop({ type: [String], default: [] })
  tags: string[];

  /** 去重指纹：hash(kind + 归一化内容 + scope)，用于幂等 */
  @Prop({ required: true })
  dedupKey: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const AgentMemorySchema = SchemaFactory.createForClass(AgentMemory);

// 主检索：按 agent + scope + 层 + 状态
AgentMemorySchema.index({ agentId: 1, scopeType: 1, scopeId: 1, tier: 1, status: 1 });
// 排序：评价衰减
AgentMemorySchema.index({ agentId: 1, 'evaluation.outcomeScore': -1, 'evaluation.lastAccessedAt': -1 });
// 幂等：仅 active 状态下唯一（superseded/archived 允许同 dedupKey 保留历史）
AgentMemorySchema.index({ dedupKey: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
// 团队检索
AgentMemorySchema.index({ scopeType: 1, scopeId: 1, tier: 1, status: 1 });
