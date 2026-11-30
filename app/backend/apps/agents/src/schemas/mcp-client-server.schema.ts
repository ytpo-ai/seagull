import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type McpClientServerDocument = McpClientServer & Document;

export type McpClientTransport = 'streamable-http' | 'sse' | 'stdio';

/**
 * MCP Client 侧接入的外部 MCP server 配置（PLAN-0279 / REQ-0180）。
 * 鉴权 header 以 AES-256-GCM 密文落库（`headersCiphertext`），接口不回显明文。
 */
@Schema({ timestamps: true, collection: 'agent_mcp_client_servers' })
export class McpClientServer {
  @Prop({ required: true, unique: true })
  id: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true, enum: ['streamable-http', 'sse', 'stdio'] })
  transport: McpClientTransport;

  /** streamable-http / sse 的 endpoint URL。 */
  @Prop()
  url?: string;

  /** stdio 的可执行命令。 */
  @Prop()
  command?: string;

  /** stdio 的命令行参数。 */
  @Prop({ type: [String], default: [] })
  args?: string[];

  /** stdio 子进程环境变量（可含 secret，明文存 DB，仅供本机 stdio 场景）。 */
  @Prop({ type: Object })
  env?: Record<string, string>;

  /** 鉴权 header 的密文（`JSON.stringify(headers)` → AES-256-GCM）。 */
  @Prop()
  headersCiphertext?: string;

  @Prop({ default: true })
  enabled: boolean;

  @Prop({ enum: ['connected', 'disconnected', 'error', 'unknown'], default: 'unknown' })
  lastStatus?: string;

  @Prop()
  lastCheckedAt?: Date;

  @Prop()
  lastDiscoveredAt?: Date;

  @Prop({ type: Number, default: 0 })
  discoveredToolCount?: number;
}

export const McpClientServerSchema = SchemaFactory.createForClass(McpClientServer);
