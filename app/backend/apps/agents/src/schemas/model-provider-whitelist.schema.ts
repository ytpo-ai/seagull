import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type ModelProviderWhitelistDocument = ModelProviderWhitelist & Document;

/** 模型外部渠道白名单（单条配置文档，key 固定 'default'）。 */
@Schema({ collection: 'model_provider_whitelist', timestamps: true })
export class ModelProviderWhitelist {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, unique: true, trim: true })
  key: string;

  /** 白名单内的外部渠道（models.dev provider 键）。 */
  @Prop({ type: [String], default: [] })
  providers: string[];

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const ModelProviderWhitelistSchema = SchemaFactory.createForClass(ModelProviderWhitelist);

ModelProviderWhitelistSchema.index({ key: 1 }, { unique: true });
