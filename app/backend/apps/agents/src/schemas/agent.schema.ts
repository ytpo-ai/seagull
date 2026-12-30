import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { Position } from '../../../../src/shared/position';
import { AGENT_TIERS, AgentTier } from '../../../../src/shared/agent-tier';

export const AGENT_LIFECYCLE_STATUSES = ['active', 'superseded', 'archived'] as const;

export type AgentLifecycleStatus = (typeof AGENT_LIFECYCLE_STATUSES)[number];

export type AgentDocument = Agent & Document;

@Schema({ timestamps: true, collection: 'agent_bots' })
export class Agent {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
  @Prop({ required: true })
  name: string;

  /** bot 工号（`1 个大写字母 + 4 位数字`，如 B0004）：稳定配置键，与可变 name 解耦。 */
  @Prop({ type: String, trim: true })
  no?: string;

  @Prop({ required: true, trim: true })
  roleId: string;

  @Prop({ enum: AGENT_TIERS, default: 'executor', index: true })
  tier?: AgentTier;

  @Prop(raw({
    id: { type: String, required: true },
    name: { type: String, required: true },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    maxTokens: { type: Number, required: true },
    temperature: { type: Number },
    topP: { type: Number },
    providerId: { type: String, required: false },
    reasoning: {
      type: {
        enabled: { type: Boolean, default: false },
        effort: { type: String, enum: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'] },
        verbosity: { type: String, enum: ['low', 'medium', 'high'] },
      },
    },
  }))
  model: {
    id: string;
    name: string;
    provider: string;
    model: string;
    maxTokens: number;
    temperature?: number;
    topP?: number;
    providerId?: string;
    reasoning?: {
      enabled: boolean;
      effort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
      verbosity?: 'low' | 'medium' | 'high';
    };
  };

  @Prop({ type: [String], default: [] })
  capabilities: string[];

  @Prop()
  systemPrompt?: string;

  @Prop(raw({
    scene: { type: String, trim: true },
    role: { type: String, trim: true },
  }))
  promptTemplateRef?: {
    scene: string;
    role: string;
  };

  @Prop({ default: true })
  isActive: boolean;

  /** 内置 seed Bot 标记（base team 4 个平台默认 Bot 不可删除，REQ-0199） */
  @Prop({ type: Boolean, default: false })
  seed?: boolean;

  /** 生命周期状态（AGENT_HANDOVER.MD §6）：active→superseded/archived；归档 agent 不再接收新任务/新记忆写入 */
  @Prop({ enum: AGENT_LIFECYCLE_STATUSES, default: 'active', index: true })
  lifecycleStatus?: AgentLifecycleStatus;

  /** 是否可认领（REQ-0279）：false 时禁止认领，仅管理页管理员可编辑。历史数据缺省视为 true。 */
  @Prop({ type: Boolean, default: true })
  claimable?: boolean;

  /** 创建者员工 id（REQ-0279）：非管理员创建 bot 时自动落 creator 绑定 claim。 */
  @Prop({ type: String, index: true })
  createdBy?: string;

  @Prop({ type: Object, default: {} })
  config?: Record<string, unknown>;

  @Prop({ type: [String], default: [] })
  tools: string[]; // 可使用的工具ID列表

  @Prop({ type: [String], default: [] })
  skills?: string[]; // 已启用的技能ID列表（绑定池，运行时可检索激活）

  @Prop({ type: [String], default: [] })
  defaultActiveSkillIds?: string[]; // 默认激活的技能ID子集（⊆ skills，LLM Proxy 常驻注入全文）

  @Prop(raw({
    workEthic: { type: Number, default: 80 },
    creativity: { type: Number, default: 75 },
    leadership: { type: Number, default: 70 },
    teamwork: { type: Number, default: 80 }
  }))
  personality: {
    workEthic: number; // 工作伦理 0-100
    creativity: number; // 创造力 0-100
    leadership: number; // 领导力 0-100
    teamwork: number; // 团队协作 0-100
  };

  @Prop({ default: 80 })
  learningAbility: number; // 学习能力 0-100

  @Prop()
  salary?: number;

  @Prop()
  performanceScore?: number;

  @Prop()
  apiKeyId?: string; // 关联的API密钥ID

  @Prop({ index: true })
  projectId?: string; // 所属项目ID，为空表示全局 Agent（REQ-0165：设项目后独占，不可再分配给其他项目）

  /** 项目内角色：manager=管理 / member=非管理；仅当 projectId 存在时有效（REQ-0165）。 */
  @Prop({ enum: ['manager', 'member'], default: 'member' })
  projectRole?: 'manager' | 'member';

  @Prop({ type: String, index: true })
  position?: Position; // 岗位（专属助理继承维度，与 role/tier 解耦）

  @Prop({ type: String })
  assistantTemplatePosition?: string; // 岗位助理模版：记录岗位 code；每岗位至多一个模版（scope=position 时有效）

  /** 助理模版范围：global=全局唯一模版 / position=岗位模版（配合 assistantTemplatePosition）。 */
  @Prop({ type: String, enum: ['global', 'position'] })
  assistantTemplateScope?: 'global' | 'position';
}

export const AgentSchema = SchemaFactory.createForClass(Agent);

// Create index on apiKeyId for efficient queries
AgentSchema.index({ apiKeyId: 1 });
AgentSchema.index({ projectId: 1, isActive: 1 });
// bot 工号唯一（稀疏，仅对有 no 的文档生效）
AgentSchema.index({ no: 1 }, { unique: true, sparse: true });

// 每岗位至多一个助理模版（assistantTemplatePosition 非空才参与唯一约束）
AgentSchema.index(
  { assistantTemplatePosition: 1 },
  {
    unique: true,
    partialFilterExpression: { assistantTemplatePosition: { $type: 'string' } },
  },
);

// 全局助理模版唯一（scope=global 非空才参与唯一约束）
AgentSchema.index(
  { assistantTemplateScope: 1 },
  {
    unique: true,
    partialFilterExpression: { assistantTemplateScope: 'global' },
  },
);
