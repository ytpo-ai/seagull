import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ToolDocument = Tool & Document;

@Schema({ timestamps: true, collection: 'agent_tools' })
export class Tool {
  @Prop({ required: true, unique: true })
  id: string;

  @Prop({ index: true })
  canonicalId?: string;

  @Prop({ index: true })
  provider?: string;

  @Prop({ index: true })
  toolkitId?: string;

  @Prop({ index: true })
  namespace?: string;

  @Prop()
  resource?: string;

  @Prop()
  action?: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  description: string;

  @Prop()
  prompt?: string;

  @Prop({ 
    required: true, 
    enum: ['code_execution', 'web_search', 'file_operation', 'data_analysis', 'video_editing', 'api_call', 'custom'] 
  })
  type: 'code_execution' | 'web_search' | 'file_operation' | 'data_analysis' | 'video_editing' | 'api_call' | 'custom';

  @Prop({ required: true })
  category: string;

  @Prop({ type: [String], default: [] })
  capabilitySet?: string[];

  @Prop({ type: [String], default: [] })
  tags?: string[];

  @Prop({ enum: ['active', 'hidden', 'deprecated'], default: 'active' })
  status?: 'active' | 'hidden' | 'deprecated';

  @Prop({ default: false })
  deprecated?: boolean;

  @Prop()
  replacedBy?: string;

  @Prop({ type: [String], default: [] })
  aliases?: string[];

  @Prop({ default: true })
  enabled: boolean;

  @Prop({ type: Object })
  config?: any;

  @Prop({ type: Object })
  inputSchema?: any;

  @Prop({ type: Object })
  outputSchema?: any;

  /**
   * 默认调试输入：工具内置的一份调试预填参数（JSON 对象），供管理端「工具调试」Tab 预填。
   * 仅作为调试默认值，不影响执行鉴权与参数校验。
   */
  @Prop({ type: Object })
  debugInput?: any;

  @Prop({ type: [{
    id: String,
    name: String,
    description: String,
    level: { type: String, enum: ['basic', 'intermediate', 'advanced', 'admin'] }
  }] })
  requiredPermissions: {
    id: string;
    name: string;
    description: string;
    level: 'basic' | 'intermediate' | 'advanced' | 'admin';
  }[];

  /**
   * 终态工具标记：当此工具成功执行后，agent executor 立即终止当前 session 的 tool-calling 循环。
   * 用于 submit-task、submit-task-run-result 等"执行即终结"的编排工具，防止 LLM 重复调用导致死循环。
   */
  @Prop({ default: false })
  terminal?: boolean;

  /**
   * @deprecated 由 `builtinForAllBots` 取代，仅保留字段兼容历史数据，运行时不再读取。
   */
  @Prop({ default: false })
  authFree?: boolean;

  /**
   * 全员内置标记：勾选后该工具对所有 bot 默认可用（运行时动态合并，不改写 bot.tools）。
   * 由「工具管理 → 配置 → 全员 bot 默认内置」维护；seed 只在首次创建时按 catalog 初始值写入，
   * 已存在工具不会被 seed 覆盖，保证页面设置持久。
   */
  @Prop({ default: false, index: true })
  builtinForAllBots?: boolean;

  @Prop({ default: 0 })
  tokenCost?: number;

  @Prop({ default: 0 })
  executionTime?: number;

  @Prop({ type: Object, required: false })
  implementation?: {
    type: 'built_in' | 'api_call' | 'script' | 'mcp_client';
    endpoint?: string;
    script?: string;
    parameters: any;
  };
}

export const ToolSchema = SchemaFactory.createForClass(Tool);
