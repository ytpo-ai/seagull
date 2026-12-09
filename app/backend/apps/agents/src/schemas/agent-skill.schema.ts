import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type SkillDocument = Skill & Document;

export type SkillProvenanceSource = 'manual' | 'hr-synthesis';
// 生命周期（D-025）：candidate → 审核 → active → deprecated。
// experimental/disabled 为旧发布态，待一次性迁移（experimental→candidate、disabled→deprecated）。
export type SkillStatus = 'active' | 'experimental' | 'deprecated' | 'disabled' | 'candidate';

@Schema({ timestamps: true, collection: 'agent_skills' })
export class Skill {
  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;

  @Prop({ required: true, unique: true })
  id: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true, lowercase: true, trim: true })
  slug: string;

  @Prop({ required: true })
  description: string;

  @Prop({ default: 'general' })
  category: string;

  @Prop({ type: [String], default: [] })
  tags: string[];

  /**
   * 激活标签（独立于普通 tags）：`{level}:{label}:{rule}`（rule ∈ must/no/enable），
   * 运行时按任务上下文 tags 逐层匹配决定是否注入正文。普通标签只存 `tags`，激活标签只存此字段。
   */
  @Prop({ type: [String], default: [] })
  activationTags?: string[];

  /** 项目归属：空/缺省 = 全局 skill；有值 = 项目专属 skill */
  @Prop({ index: true })
  projectId?: string;

  @Prop({ enum: ['active', 'experimental', 'deprecated', 'disabled', 'candidate'], default: 'active' })
  status: SkillStatus;

  @Prop({ type: Object })
  metadata?: Record<string, any>;

  @Prop()
  content?: string;

  @Prop({ default: 'text/markdown' })
  contentType?: string;

  @Prop()
  contentHash?: string;

  @Prop({ default: 0 })
  contentSize?: number;

  @Prop()
  contentUpdatedAt?: Date;

  @Prop()
  metadataUpdatedAt?: Date;

  @Prop({
    type: {
      scene: { type: String, required: true, trim: true },
      role: { type: String, required: true, trim: true },
    },
    required: false,
  })
  promptTemplateRef?: {
    scene: string;
    role: string;
  };

  /** 全员 bot 默认内置：创建 bot / seed 导入时自动绑定并默认激活（勾选当刻回填存量 bot）。 */
  @Prop({ default: false })
  builtinForAllBots?: boolean;

  /** 部署到执行 Agent：Rock 部署绑定了该 skill 的 bot 时安装到执行器 skill 目录。 */
  @Prop({ default: false })
  deployToExecutor?: boolean;

  /** 每 bot 身份模板：部署时按 bot 数据渲染成 `bot-{no}` skill（占位符替换），slug/目录动态为 `bot-{no}`。 */
  @Prop({ default: false })
  perBotIdentity?: boolean;

  /** 溯源（D-025）：HR 提炼来源 + 提炼来源 run，可打包/可分发 */
  @Prop({
    type: {
      source: { type: String, enum: ['manual', 'hr-synthesis'], default: 'manual' },
      refRunIds: { type: [String], default: [] },
    },
    default: { source: 'manual', refRunIds: [] },
  })
  provenance?: {
    source: SkillProvenanceSource;
    refRunIds?: string[];
  };
}

export const SkillSchema = SchemaFactory.createForClass(Skill);

SkillSchema.index({ slug: 1 }, { unique: true });
SkillSchema.index({ status: 1, category: 1 });
SkillSchema.index({ builtinForAllBots: 1 });
