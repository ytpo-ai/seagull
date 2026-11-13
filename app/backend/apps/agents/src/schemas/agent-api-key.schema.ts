import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AgentApiKeyDocument = AgentApiKey & Document;

/**
 * Agent 级长期 API Key（D-019）
 * - 与 ProjectApiKey（项目级网关认证）分层：本集合承载 agent 级代理鉴权。
 * - 明文 key 仅在生成时返回一次，存储为 sha256 哈希。
 */
@Schema({ timestamps: true, collection: 'agent_api_keys' })
export class AgentApiKey {
  @Prop({ required: true, index: true })
  agentId: string;

  /** Agent API Key 的 sha256 哈希值（唯一） */
  @Prop({ required: true, unique: true })
  keyHash: string;

  /** 明文 key 前缀（如 sk-agent-），用于 UI 识别 */
  @Prop({ required: true })
  keyPrefix: string;

  @Prop({ default: 'default' })
  name: string;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ type: Date })
  expiresAt?: Date;

  @Prop({ type: Date })
  lastUsedAt?: Date;

  /** 轮换溯源：由哪个旧 key 轮换而来 */
  @Prop({ type: String })
  rotatedFromKeyId?: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const AgentApiKeySchema = SchemaFactory.createForClass(AgentApiKey);

AgentApiKeySchema.index({ agentId: 1, isActive: 1 });
