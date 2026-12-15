import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { ProviderType, AuthType, ProviderStatus } from '@libs/contracts';

export type ProviderDocument = Provider & Document;

@Schema({ collection: 'agent_providers', timestamps: true })
export class Provider {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, unique: true, trim: true })
  name: string;

  @Prop({ required: true, enum: ['openai-compatible', 'anthropic', 'gemini'] })
  type: ProviderType;

  @Prop({ required: true, enum: ['api-key'], default: 'api-key' })
  authType: AuthType;

  @Prop({ required: true, trim: true })
  baseUrl: string;

  @Prop({ type: Object, required: false })
  endpoints?: Record<string, { baseUrl: string }>;

  @Prop({ required: true })
  apiKeyCiphertext: string;

  @Prop({ required: true })
  apiKeyHint: string;

  @Prop({ required: true, enum: ['active', 'disabled'], default: 'active' })
  status: ProviderStatus;

  @Prop({ trim: true, index: true, sparse: true })
  presetKey?: string;

  @Prop({ type: [String], default: [] })
  supportedModels: string[];

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const ProviderSchema = SchemaFactory.createForClass(Provider);

// team 内名称唯一
ProviderSchema.index({ name: 1 }, { unique: true });

// 按 presetKey + status 查询
ProviderSchema.index({ presetKey: 1, status: 1 });

// 按状态查询
ProviderSchema.index({ status: 1 });
