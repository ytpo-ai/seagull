import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type AgentApiKeyDocument = AgentApiKey & Document;

/**
 * Agent 级长期 API Key（D-019，REQ-0166）
 * - 与 ProjectApiKey（项目级网关认证）分层：本集合承载 agent 级代理鉴权。
 * - 明文 key 仅在生成时返回一次；存储改为 AES-256-GCM 可逆密文（keyCiphertext），
 *   并保留确定性指纹（keyFingerprint，sha256）用于鉴权查表（AES-GCM 随机 IV 不可比）。
 * - 明文恢复（getKeyPlaintext）仅对受信内部服务开放。
 */
@Schema({ timestamps: true, collection: 'agent_api_keys' })
export class AgentApiKey {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, index: true })
  agentId: string;

  /** Agent API Key 的确定性查表指纹（sha256，唯一；非明文/非可逆密文）。 */
  @Prop({ required: true, unique: true })
  keyFingerprint: string;

  /** Agent API Key 的 AES-256-GCM 可逆密文（`iv:authTag:ciphertext`，供内部 runtime 取明文）。 */
  @Prop({ required: false })
  keyCiphertext?: string;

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
