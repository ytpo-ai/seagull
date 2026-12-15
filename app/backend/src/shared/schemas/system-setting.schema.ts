import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, SchemaTypes } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

/**
 * 系统设置（键值集合 system_settings）。
 * 支持 `auth.requireMfa` 等全局开关；value 为布尔/字符串/JSON（Mixed）。
 */
export type SystemSettingDocument = SystemSetting & Document;

@Schema({ timestamps: true, collection: 'system_settings' })
export class SystemSetting {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, unique: true, index: true })
  key: string;

  @Prop({ type: SchemaTypes.Mixed })
  value?: unknown;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const SystemSettingSchema = SchemaFactory.createForClass(SystemSetting);
