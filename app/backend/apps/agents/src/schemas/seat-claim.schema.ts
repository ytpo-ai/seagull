import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type SeatClaimDocument = SeatClaim & Document;

/**
 * agent bot ↔ 员工认领关系（D-033）。
 * - agentBotId 唯一：一个 agent bot 只能被一个员工认领（排他性，S4 由唯一索引保证）。
 * - 长期绑定：员工离线不解除（离线 ≠ 离职），换人走显式交接（release/handoff）。
 */
@Schema({ timestamps: true, collection: 'seat_claims' })
export class SeatClaim {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, unique: true, index: true })
  agentBotId: string;

  @Prop({ required: true, index: true })
  employeeId: string;

  /** 认领时间（ISO 字符串）。 */
  @Prop({ required: true })
  claimedAt: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const SeatClaimSchema = SchemaFactory.createForClass(SeatClaim);

SeatClaimSchema.index({ employeeId: 1 });
