import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type ConnectorClientDocument = ConnectorClient & Document;

/**
 * Rock 客户端身份（员工级，REQ-003 鉴权扩展）。
 * - Rock 是员工工作台，一个 clientId 绑定一个员工 employeeId。
 * - 与 agent 级 AgentApiKey 区分：agent key 解析到 agentId（bot），client key 解析到 employeeId（员工）。
 */
@Schema({ timestamps: true, collection: 'connector_clients' })
export class ConnectorClient {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, unique: true, index: true })
  clientId: string;

  @Prop({ required: true, index: true })
  employeeId: string;

  @Prop({ required: true, unique: true })
  keyHash: string;

  @Prop({ required: true })
  keyPrefix: string;

  @Prop({ required: true })
  name: string;

  @Prop({ default: true })
  isActive: boolean;

  @Prop()
  lastSeenAt?: Date;

  @Prop()
  ipAddress?: string;

  @Prop()
  lastHeartbeatAt?: Date;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const ConnectorClientSchema = SchemaFactory.createForClass(ConnectorClient);
