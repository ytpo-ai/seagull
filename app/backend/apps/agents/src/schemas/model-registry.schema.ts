import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ModelCapability, ModelStatus } from '@libs/contracts';

export type ModelRegistryDocument = ModelRegistry & Document;

@Schema({ collection: 'agent_model_registry', timestamps: true })
export class ModelRegistry {
  @Prop({ required: true, unique: true, trim: true })
  id: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ trim: true })
  availability?: string;

  @Prop({ type: Boolean, default: false })
  deprecated?: boolean;

  /** 数据来源：'models.dev'（目录同步）/ 未设置（自定义或预设导入） */
  @Prop({ trim: true, index: true })
  source?: string;

  /** 模型系列（family），如 kimi/qwen/gpt/.../other，models.dev 同步时按 model-families.json 计算 */
  @Prop({ trim: true, index: true })
  family?: string;

  @Prop({ required: true, lowercase: true, trim: true })
  provider: string;

  @Prop({ required: true, lowercase: true, trim: true })
  model: string;

  // === 新增字段（REQ-001：渠道化架构改造） ===

  /** 模型分类（替代原 provider 枚举的分类含义），如 'openai' | 'anthropic' | 'deepseek' */
  @Prop({ trim: true, index: true })
  category?: string;

  /** 模型能力标签：'chat' | 'code' | 'reasoning' | 'vision' | 'tool_use' | 'image_gen' */
  @Prop({ type: [String], default: [] })
  capabilities?: ModelCapability[];

  /** 上下文窗口长度（tokens） */
  @Prop({ type: Number })
  contextLength?: number;

  /** 最大输出 tokens */
  @Prop({ type: Number })
  maxOutputLength?: number;

  /** 发布时间（models.dev release_date，用于排序/筛选） */
  @Prop({ trim: true })
  releaseDate?: string;

  /** 模型启用状态 */
  @Prop({ type: String, enum: ['active', 'disabled'], default: 'active', index: true })
  status: ModelStatus;

  @Prop({ type: Number, default: 4096 })
  maxTokens?: number;

  @Prop({ type: Number, default: 0.7 })
  temperature?: number;

  @Prop({ type: Number, default: 1 })
  topP?: number;

  @Prop({
    type: {
      input: { type: Number },
      output: { type: Number },
      cache_read: { type: Number },
      cache_write: { type: Number },
      reasoning: { type: Number },
    },
    _id: false,
    default: undefined,
  })
  cost?: {
    input?: number;
    output?: number;
    cache_read?: number;
    cache_write?: number;
    reasoning?: number;
  };

  @Prop({
    type: {
      enabled: { type: Boolean, default: false },
      effort: { type: String, enum: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'] },
      verbosity: { type: String, enum: ['low', 'medium', 'high'] },
    },
    default: undefined,
  })
  reasoning?: {
    enabled: boolean;
    effort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
    verbosity?: 'low' | 'medium' | 'high';
  };

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const ModelRegistrySchema = SchemaFactory.createForClass(ModelRegistry);

ModelRegistrySchema.index({ provider: 1, model: 1 }, { unique: true });
ModelRegistrySchema.index({ category: 1, status: 1 });
ModelRegistrySchema.index({ capabilities: 1 });
