import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type ConnectorClientToolStatusDocument = ConnectorClientToolStatus & Document;

/** One tool's latest service-liveness row reported by a Rock client. */
@Schema({ _id: false })
export class ConnectorClientToolRow {
  @Prop({ required: true })
  id: string;

  @Prop({ required: true })
  running: boolean;

  @Prop()
  version?: string;

  @Prop()
  lastCheckedAt?: string;
}

export const ConnectorClientToolRowSchema = SchemaFactory.createForClass(ConnectorClientToolRow);

/**
 * 一个 Rock 客户端最近上报的外部 agent 工具服务状态（每 clientId 一份，upsert）。
 * - 数据来自 Rock 的 `rock-tool-inventory` 周期探测上报（`POST /v1/connectors/tool-status`）。
 */
@Schema({ timestamps: true, collection: 'connector_client_tool_statuses' })
export class ConnectorClientToolStatus {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;

  @Prop({ required: true, unique: true, index: true })
  clientId: string;

  @Prop({ required: true, index: true })
  employeeId: string;

  @Prop({ type: [ConnectorClientToolRowSchema], default: [] })
  tools: ConnectorClientToolRow[];

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const ConnectorClientToolStatusSchema = SchemaFactory.createForClass(ConnectorClientToolStatus);
