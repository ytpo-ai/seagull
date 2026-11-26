import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export type LlmLogDocument = LlmLog & Document;

/**
 * LLM Proxy 全局转发日志（REQ-0136）：每次 LLM 请求（直连/中转、流式/非流式、成功/失败）落一条。
 * 字段对齐 Rock `rock-llm-relay` 的 `RelayForwardLog` + Seagull 业务字段（模型映射/溯源/耗时/tokens/cost）。
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'llm_logs' })
export class LlmLog {
  @Prop({ required: true, unique: true, default: uuidv4 })
  id: string;

  @Prop({ default: Date.now })
  timestamp: Date;

  /** 请求到达时间（ISO，转发前）。 */
  @Prop({ type: Date })
  startedAt?: Date;

  /** 转发耗时（ms）。 */
  @Prop({ type: Number })
  durationMs?: number;

  /** Seagull agent id（直连=key 解析；中转=bot id）。 */
  @Prop()
  agentId?: string;

  /** bot id（中转）；直连回退 agentId。 */
  @Prop()
  agentBotId?: string;

  /** bot 名称。 */
  @Prop()
  botName?: string;

  /** 认领员工（中转）。 */
  @Prop()
  employeeId?: string;

  /** Rock 实例身份（中转）。 */
  @Prop()
  connectorClientId?: string;

  /** 是否经 Rock 中转。 */
  @Prop({ default: false })
  relayed: boolean;

  @Prop({ enum: ['chat-completions', 'openai-responses', 'anthropic-messages'] })
  wireProtocol?: 'chat-completions' | 'openai-responses' | 'anthropic-messages';

  /** 路径后缀，如 `/chat/completions` / `/responses`。 */
  @Prop()
  pathSuffix?: string;

  /** DSH 会话 id（`x-rock-session-id` header 或 body `sessionId`）。 */
  @Prop()
  rockSessionId?: string;

  /** 外部工具会话 id（`x-session-id` / `x-conversation-id`）。 */
  @Prop()
  toolSessionId?: string;

  /** 原始请求 `model`。 */
  @Prop()
  requestModel?: string;

  /** 映射后的模型：中转=`seagull-relay` 占位；直连=实际模型。 */
  @Prop()
  mappedModel?: string;

  /** bot 绑定真实模型。 */
  @Prop()
  boundModel?: string;

  /** 上游 HTTP 状态码。 */
  @Prop({ type: Number })
  status?: number;

  @Prop({ required: true })
  success: boolean;

  /** 失败诊断。 */
  @Prop()
  error?: string;

  @Prop({
    type: {
      input: { type: Number },
      output: { type: Number },
      reasoning: { type: Number },
      cacheRead: { type: Number },
      cacheWrite: { type: Number },
      total: { type: Number },
    },
    _id: false,
  })
  tokens?: {
    input?: number;
    output?: number;
    reasoning?: number;
    cacheRead?: number;
    cacheWrite?: number;
    total?: number;
  };

  @Prop({ type: Number })
  cost?: number;

  @Prop()
  routingReason?: string;

  @Prop({ type: Boolean })
  memoryDegraded?: boolean;
}

export const LlmLogSchema = SchemaFactory.createForClass(LlmLog);

LlmLogSchema.index({ timestamp: -1 });
LlmLogSchema.index({ agentBotId: 1, timestamp: -1 });
LlmLogSchema.index({ employeeId: 1, timestamp: -1 });
LlmLogSchema.index({ connectorClientId: 1, timestamp: -1 });
LlmLogSchema.index({ relayed: 1, timestamp: -1 });
LlmLogSchema.index({ status: 1, timestamp: -1 });
