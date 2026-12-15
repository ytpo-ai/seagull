import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type ConnectorEventDocument = ConnectorEvent & Document;
export type ConnectorEventStatus = 'stored' | 'routed';

/**
 * SDK 事件上报的原始事件存储（AGENT_CONNECTOR_PROTOCOL.MD §6）。
 * - eventId 唯一：幂等去重（S2 事件丢失重试幂等）+ 可回放/审计。
 * - 只存原始事件，具体「去向」（usage 聚合 / action-logs / 记忆抽取 / 评价）由 ConnectorEventService 路由。
 */
@Schema({ timestamps: true, collection: 'connector_events' })
export class ConnectorEvent {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, unique: true })
  eventId: string;

  @Prop({ required: true, index: true })
  sessionId: string;

  @Prop({ required: true, index: true })
  agentId: string;

  /** 关联的工作队列任务 id（从 session 回填，供任务详情查询回传事件）。 */
  @Prop({ index: true })
  taskId?: string;

  @Prop({ required: true, index: true })
  type: string;

  /** 客户端上报时间（ISO 字符串，保留外部 agent 时钟） */
  @Prop({ required: true })
  timestamp: string;

  @Prop({ type: Object, default: {} })
  payload: Record<string, unknown>;

  /** 事件溯源（REQ-003）：经 Rock 转发时记录认领员工 / Rock 实例 / 是否转发。 */
  @Prop()
  employeeId?: string;

  @Prop()
  connectorClientId?: string;

  @Prop({ default: false })
  relayed?: boolean;

  @Prop({ enum: ['stored', 'routed'], default: 'stored' })
  status: ConnectorEventStatus;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const ConnectorEventSchema = SchemaFactory.createForClass(ConnectorEvent);

ConnectorEventSchema.index({ sessionId: 1, timestamp: 1 });
ConnectorEventSchema.index({ agentId: 1, type: 1, createdAt: -1 });
