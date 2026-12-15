import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type ConnectorSessionDocument = ConnectorSession & Document;
export type ConnectorSessionStatus = 'active' | 'completed';

/**
 * 外部 agent 工具「以某 seagull agent 角色执行」的绑定会话（AGENT_CONNECTOR_PROTOCOL.MD §4）。
 * - sessionId：外部工具后续拉上下文 / 上报事件 / 结束会话的主键。
 * - idempotencyKey：createSession 幂等键（B3），防重复开会话导致额度/记忆错挂。
 */
@Schema({ timestamps: true, collection: 'connector_sessions' })
export class ConnectorSession {
  @Prop({ required: true, unique: true })
  id: string;

  @Prop({ required: true, unique: true })
  sessionId: string;

  @Prop({ required: true, index: true })
  agentId: string;

  /** 关联的工作队列任务 id（rock 为任务拉起会话时写入，供事件回链到任务）。 */
  @Prop({ index: true })
  taskId?: string;

  /** 发起该会话的 Rock 客户端 id（供在线/执行中按机器统计）。 */
  @Prop({ index: true })
  connectorClientId?: string;

  /** 发起该会话的员工 id（冗余，便于归属查询）。 */
  @Prop({ index: true })
  employeeId?: string;

  @Prop({ required: true })
  connectorType: string;

  @Prop({ required: true })
  scenario: string;

  @Prop({ type: [String], default: [] })
  contextLayers: string[];

  /** 客户端幂等键（B3）；无 key 时按 connectorType+agentId+scenario 复用未结束会话 */
  @Prop({ type: String, unique: true, sparse: true })
  idempotencyKey?: string;

  @Prop({ enum: ['active', 'completed'], default: 'active' })
  status: ConnectorSessionStatus;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const ConnectorSessionSchema = SchemaFactory.createForClass(ConnectorSession);

ConnectorSessionSchema.index({ connectorType: 1, agentId: 1, scenario: 1, status: 1 });

ConnectorSessionSchema.pre('validate', function (this: ConnectorSessionDocument, next) {
  if (!this.id) {
    this.id = this.sessionId;
  }
  next();
});
