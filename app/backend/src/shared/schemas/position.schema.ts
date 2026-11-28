import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type PositionDocument = Position & Document;

@Schema({ timestamps: true, collection: 'u_positions' })
export class Position {
  @Prop({ required: true, unique: true })
  id: string;

  @Prop({ required: true, unique: true })
  name: string;

  /**
   * 岗位 code（唯一）。用于「专属助理岗位继承」（Agent.assistantTemplatePosition 按 code 匹配）。
   * 初始种子沿用历史 8 个岗位 slug，保证存量模版 Bot 继承关系不中断。
   */
  @Prop({ required: true, unique: true })
  code: string;

  @Prop()
  description?: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const PositionSchema = SchemaFactory.createForClass(Position);
