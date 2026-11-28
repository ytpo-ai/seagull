import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type PasswordResetDocument = PasswordReset & Document;

@Schema({ timestamps: true, collection: 'u_password_resets' })
export class PasswordReset {
  @Prop({ required: true, unique: true })
  id: string;

  @Prop({ required: true, index: true })
  employeeId: string;

  @Prop({ required: true, index: true })
  email: string;

  // 重置链接 token（唯一）
  @Prop({ required: true, unique: true })
  token: string;

  @Prop({ required: true })
  expiresAt: Date;

  @Prop()
  usedAt?: Date;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const PasswordResetSchema = SchemaFactory.createForClass(PasswordReset);
