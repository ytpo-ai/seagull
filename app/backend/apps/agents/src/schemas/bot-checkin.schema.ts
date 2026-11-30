import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type BotCheckinDocument = BotCheckin & Document;

/**
 * Bot 打卡记录（Onboarding 引导体验「云端 → Rock 任务下发」）。
 * 由内置工具 `builtin.work.checkin.create` 写入；概览页「Bot 打卡看板」读取展示。
 */
@Schema({ timestamps: true, collection: 'bot_checkins' })
export class BotCheckin {
  @Prop({ required: true, unique: true })
  id: string;

  /** 执行打卡的 agent bot id（agent_bots.id，未知时回退 'unknown'）。 */
  @Prop({ required: true, index: true })
  agentId: string;

  /** 打卡 bot 显示名（冗余，读时直接展示，避免二次 join）。 */
  @Prop({ required: true })
  botName: string;

  /** 执行器（agent runner：dsh / codex / opencode / pi 等）。 */
  @Prop({ default: '' })
  executor: string;

  /** 打卡备注（可选）。 */
  @Prop({ default: '' })
  note: string;

  @Prop({ default: Date.now, index: true })
  checkedInAt: Date;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const BotCheckinSchema = SchemaFactory.createForClass(BotCheckin);

BotCheckinSchema.index({ agentId: 1, checkedInAt: -1 });
