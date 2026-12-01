import { Inject, Injectable, Logger, UnauthorizedException, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../../schemas/agent-role.schema';
import { Provider, ProviderDocument } from '../../../schemas/provider.schema';
import { ModelRegistry, ModelRegistryDocument } from '../../../schemas/model-registry.schema';
import { AgentMessage, AgentMessageDocument } from '../../../schemas/agent-message.schema';
import { AgentSession, AgentSessionDocument } from '../../../schemas/agent-session.schema';
import { Skill, SkillDocument } from '../../../schemas/agent-skill.schema';
import { AgentApiKeyService } from '../../agent-api-keys/agent-api-key.service';
import { MemoryRouterService } from '../../memory/memory-router.service';
import { MemoryScope, MemoryTier } from '../../memory/contracts/memory-provider.interface';
import { ProxyService, type ProxyChatResult, type ProxyChatUsage } from '../../proxy';
import { ModelPricingService } from '../../models/model-pricing.service';
import { SeatClaimService } from '../seat-claim/seat-claim.service';
import { LlmLogService } from '../../llm-logs/llm-log.service';
import { SKILL_CONTENT_MAX_INJECT_LENGTH } from '../../agents/agent.constants';
import {
  buildMessageCenterEvent,
  MESSAGE_BUS,
  MESSAGE_CENTER_EVENT_SOURCE_AGENTS,
  type MessageBus,
} from '@libs/infra';
import { resolveRoleTier } from '../contracts/role-tier.resolver';
import type { RoleTier } from '../../memory/memory-guardrail.service';
import type { ChatCompletionMessage, ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ChatCompletionTool, ChatCompletionToolCall, ChatCompletionUsage, ConnectorProvenance } from './llm-proxy.types';
import type {
  ResponsesFunctionCall,
  ResponsesFunctionCallOutput,
  ResponsesInputMessage,
  ResponsesInputItem,
  ResponsesOutputItem,
  ResponsesRequest,
  ResponsesResponse,
  ResponsesStreamEvent,
  ResponsesTool,
  ResponsesUsage,
} from './llm-proxy-responses.types';
import type {
  AnthropicContentBlock,
  AnthropicMessage,
  AnthropicRequest,
  AnthropicResponse,
  AnthropicStreamEvent,
  AnthropicTextBlock,
  AnthropicTool,
  AnthropicToolResultBlock,
  AnthropicToolUseBlock,
  AnthropicUsage,
} from './llm-proxy-anthropic.types';

/** tier → 档位（D-022 静态映射，M2 v1 无 scenario 调整） */
const TIER_LEVEL: Record<RoleTier, 'high' | 'medium' | 'low'> = {
  core_kernel: 'high',
  manager: 'high',
  executor: 'medium',
  intern: 'low',
};

/** Rock 中继请求的占位模型 id：表示「由 Seagull 按 bot 绑定模型路由」，不当作显式模型覆盖。 */
const RELAY_PLACEHOLDER_MODEL = 'seagull-relay';

interface ResolvedPipeline {
  agent: AgentDocument;
  agentId: string;
  roleCode: string;
  tier: RoleTier;
  provider: ProviderDocument;
  model: ModelRegistryDocument;
  modelKey: string;
  messages: ChatCompletionMessage[];
  routingReason: string;
  quotaExceeded: boolean;
  memoryDegraded: boolean;
  provenance?: ConnectorProvenance;
}

/** 成功路径 llm_log 埋点所需的端点级元数据。 */
interface LlmLogMeta {
  startedAt: string;
  durationMs: number;
  pathSuffix: string;
  wireProtocol: 'chat-completions' | 'openai-responses' | 'anthropic-messages';
  requestModel?: string;
}

/**
 * LLM Proxy 8 步流水线（AGENT_CONNECTOR_PROTOCOL.MD §5.3）：
 * 鉴权 → 渠道解析 → 额度校验 → 记忆注入 → 模型路由 → 转发上游 → usage 回收。
 */
@Injectable()
export class LlmProxyService {
  private readonly logger = new Logger(LlmProxyService.name);

  constructor(
    private readonly agentApiKeyService: AgentApiKeyService,
    private readonly seatClaimService: SeatClaimService,
    private readonly memoryRouter: MemoryRouterService,
    private readonly proxyService: ProxyService,
    private readonly modelPricingService: ModelPricingService,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(AgentRole.name) private readonly agentRoleModel: Model<AgentRoleDocument>,
    @InjectModel(Provider.name) private readonly providerModel: Model<ProviderDocument>,
    @InjectModel(ModelRegistry.name) private readonly modelRegistryModel: Model<ModelRegistryDocument>,
    @InjectModel(AgentMessage.name) private readonly agentMessageModel: Model<AgentMessageDocument>,
    @InjectModel(AgentSession.name) private readonly agentSessionModel: Model<AgentSessionDocument>,
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    @Inject(MESSAGE_BUS) private readonly messageBus: MessageBus,
    private readonly llmLogService: LlmLogService,
  ) {}

  /** 非流式完成（内部完成 usage 回收，返回 OpenAI-compatible 响应） */
  async complete(agentApiKey: string, body: ChatCompletionRequest, provenance?: ConnectorProvenance): Promise<ChatCompletionResponse> {
    const ctx = await this.resolvePipeline(agentApiKey, body, provenance);
    return this.completeWith(ctx, body);
  }

  /** Rock 中转非流式完成：connector key 鉴权 + URL agent id，走同一流水线。 */
  async completeForBot(employeeId: string, agentBotId: string, body: ChatCompletionRequest, provenance?: ConnectorProvenance): Promise<ChatCompletionResponse> {
    const ctx = await this.resolvePipelineByBotId(employeeId, agentBotId, body, provenance);
    return this.completeWith(ctx, body);
  }

  /** Responses 非流式完成（agent key 直连）。 */
  async completeResponses(agentApiKey: string, body: ResponsesRequest, provenance?: ConnectorProvenance): Promise<ResponsesResponse> {
    const chatRequest = responsesToChatRequest(body);
    const ctx = await this.resolvePipeline(agentApiKey, chatRequest, provenance);
    return this.completeResponsesWith(ctx, chatRequest);
  }

  /** Responses 非流式完成（Rock 中转：connector key 已解析出 employeeId）。 */
  async completeForBotResponses(employeeId: string, agentBotId: string, body: ResponsesRequest, provenance?: ConnectorProvenance): Promise<ResponsesResponse> {
    const chatRequest = responsesToChatRequest(body);
    const ctx = await this.resolvePipelineByBotId(employeeId, agentBotId, chatRequest, provenance);
    return this.completeResponsesWith(ctx, chatRequest);
  }

  /** Responses 非流式完成尾段：复用 ProxyService + usage 回收，输出 Responses 格式。 */
  private async completeResponsesWith(ctx: ResolvedPipeline, chatRequest: ChatCompletionRequest): Promise<ResponsesResponse> {
    const start = Date.now();
    const sessionId = await this.beginProxyTurn(ctx, chatRequest);
    const result = await this.proxyService.chat(ctx.model, ctx.provider, ctx.messages, {
      maxTokens: chatRequest.max_tokens,
      temperature: chatRequest.temperature,
      topP: chatRequest.top_p,
      stop: chatRequest.stop,
      tools: chatRequest.tools,
      toolChoice: chatRequest.tool_choice,
    });

    this.emitRoutedMetric(ctx, result.model || ctx.modelKey);
    this.logInjectLatency(start);

    await this.recordUsage(ctx, result.content, result.usage, sessionId, {
      startedAt: new Date(start).toISOString(),
      durationMs: Date.now() - start,
      pathSuffix: '/responses',
      wireProtocol: 'openai-responses',
      requestModel: chatRequest.model,
    });
    return chatResultToResponses(result, ctx.modelKey, responsesUsageOf(result.usage));
  }

  /** Anthropic 非流式完成尾段：复用 ProxyService + usage 回收，输出 Anthropic 格式。 */
  private async completeAnthropicWith(ctx: ResolvedPipeline, chatRequest: ChatCompletionRequest): Promise<AnthropicResponse> {
    const start = Date.now();
    const sessionId = await this.beginProxyTurn(ctx, chatRequest);
    const result = await this.proxyService.chat(ctx.model, ctx.provider, ctx.messages, {
      maxTokens: chatRequest.max_tokens,
      temperature: chatRequest.temperature,
      topP: chatRequest.top_p,
      stop: chatRequest.stop,
      tools: chatRequest.tools,
      toolChoice: chatRequest.tool_choice,
    });

    this.emitRoutedMetric(ctx, result.model || ctx.modelKey);
    this.logInjectLatency(start);

    await this.recordUsage(ctx, result.content, result.usage, sessionId, {
      startedAt: new Date(start).toISOString(),
      durationMs: Date.now() - start,
      pathSuffix: '/messages',
      wireProtocol: 'anthropic-messages',
      requestModel: chatRequest.model,
    });
    return chatResultToAnthropic(result, ctx.modelKey, anthropicUsageOf(result.usage));
  }

  /** 非流式完成尾段：模型转发 + 路由度量 + usage 回收。 */
  private async completeWith(ctx: ResolvedPipeline, body: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const start = Date.now();
    const sessionId = await this.beginProxyTurn(ctx, body);

    const result = await this.proxyService.chat(ctx.model, ctx.provider, ctx.messages, {
      maxTokens: body.max_tokens,
      temperature: body.temperature,
      topP: body.top_p,
      stop: body.stop,
    });

    this.emitRoutedMetric(ctx, result.model || ctx.modelKey);
    this.logInjectLatency(start);

    const usage = result.usage === undefined ? undefined : chatCompletionsUsageOf(result.usage);

    await this.recordUsage(ctx, result.content, result.usage, sessionId, {
      startedAt: new Date(start).toISOString(),
      durationMs: Date.now() - start,
      pathSuffix: '/chat/completions',
      wireProtocol: 'chat-completions',
      requestModel: body.model,
    });

    return {
      id: `chatcmpl-${randomUUID()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: result.model || ctx.modelKey,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: result.content },
          finish_reason: result.finishReason || 'stop',
        },
      ],
      usage,
    };
  }

  /** 流式完成（SSE chunk 经 onChunk 回传，结束时 usage 回收） */
  async stream(
    agentApiKey: string,
    body: ChatCompletionRequest,
    onChunk: (chunk: ChatCompletionChunk) => void,
    provenance?: ConnectorProvenance,
  ): Promise<void> {
    const ctx = await this.resolvePipeline(agentApiKey, body, provenance);
    await this.streamWith(ctx, body, onChunk);
  }

  /** Rock 中转流式完成：connector key 鉴权 + URL agent id，走同一流水线。 */
  async streamForBot(
    employeeId: string,
    agentBotId: string,
    body: ChatCompletionRequest,
    onChunk: (chunk: ChatCompletionChunk) => void,
    provenance?: ConnectorProvenance,
  ): Promise<void> {
    const ctx = await this.resolvePipelineByBotId(employeeId, agentBotId, body, provenance);
    await this.streamWith(ctx, body, onChunk);
  }

  /** Responses 流式完成（agent key 直连）。 */
  async streamResponses(agentApiKey: string, body: ResponsesRequest, onChunk: (chunk: ResponsesStreamEvent) => void, provenance?: ConnectorProvenance): Promise<void> {
    const chatRequest = responsesToChatRequest(body);
    const ctx = await this.resolvePipeline(agentApiKey, chatRequest, provenance);
    await this.streamResponsesWith(ctx, chatRequest, onChunk);
  }

  /** Responses 流式完成（Rock 中转：connector key 已解析出 employeeId）。 */
  async streamForBotResponses(employeeId: string, agentBotId: string, body: ResponsesRequest, onChunk: (chunk: ResponsesStreamEvent) => void, provenance?: ConnectorProvenance): Promise<void> {
    const chatRequest = responsesToChatRequest(body);
    const ctx = await this.resolvePipelineByBotId(employeeId, agentBotId, chatRequest, provenance);
    await this.streamResponsesWith(ctx, chatRequest, onChunk);
  }

  /** Anthropic Messages 非流式完成（Rock 中转：connector key 已解析出 employeeId）。 */
  async completeForBotAnthropic(employeeId: string, agentBotId: string, body: AnthropicRequest, provenance?: ConnectorProvenance): Promise<AnthropicResponse> {
    const chatRequest = anthropicToChatRequest(body);
    const ctx = await this.resolvePipelineByBotId(employeeId, agentBotId, chatRequest, provenance);
    return this.completeAnthropicWith(ctx, chatRequest);
  }

  /** Anthropic Messages 流式完成（Rock 中转：connector key 已解析出 employeeId）。 */
  async streamForBotAnthropic(employeeId: string, agentBotId: string, body: AnthropicRequest, onChunk: (chunk: AnthropicStreamEvent) => void, provenance?: ConnectorProvenance): Promise<void> {
    const chatRequest = anthropicToChatRequest(body);
    const ctx = await this.resolvePipelineByBotId(employeeId, agentBotId, chatRequest, provenance);
    await this.streamAnthropicWith(ctx, chatRequest, onChunk);
  }

  /** Responses 流式完成尾段：文本按 token 流式，工具调用原子输出，usage 回收。 */
  private async streamResponsesWith(ctx: ResolvedPipeline, chatRequest: ChatCompletionRequest, onChunk: (chunk: ResponsesStreamEvent) => void): Promise<void> {
    const start = Date.now();
    const sessionId = await this.beginProxyTurn(ctx, chatRequest);
    const id = `resp_${randomUUID()}`;
    const created = Math.floor(Date.now() / 1000);
    const modelKey = ctx.modelKey;
    const messageItemId = `msg_${randomUUID()}`;
    let fullContent = '';
    let textStarted = false;

    onChunk({ type: 'response.created', response: { id, object: 'response', created_at: created, model: modelKey, status: 'in_progress', output: [] } });

    const result = await this.proxyService.streamChat(ctx.model, ctx.provider, ctx.messages, {
      onToken: (token) => {
        if (!textStarted) {
          textStarted = true;
          onChunk({ type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: messageItemId, status: 'in_progress', role: 'assistant', content: [] } });
        }
        fullContent += token;
        onChunk({ type: 'response.output_text.delta', item_id: messageItemId, output_index: 0, content_index: 0, delta: token });
      },
      maxTokens: chatRequest.max_tokens,
      temperature: chatRequest.temperature,
      topP: chatRequest.top_p,
      stop: chatRequest.stop,
      tools: chatRequest.tools,
      toolChoice: chatRequest.tool_choice,
    });

    const toolCallItems = (result.toolCalls ?? []).map((call) => ({
      type: 'function_call' as const,
      id: call.id,
      status: 'completed' as const,
      call_id: call.id,
      name: call.name,
      arguments: call.arguments,
    }));

    let outputIndex = 0;
    const output: ResponsesOutputItem[] = [];
    if (fullContent.length > 0) {
      onChunk({ type: 'response.output_text.done', item_id: messageItemId, output_index: outputIndex, content_index: 0, text: fullContent });
      const messageItem = { type: 'message' as const, id: messageItemId, status: 'completed' as const, role: 'assistant' as const, content: [{ type: 'output_text' as const, text: fullContent, annotations: [] }] };
      onChunk({ type: 'response.output_item.done', output_index: outputIndex, item: messageItem });
      output.push(messageItem);
      outputIndex += 1;
    }
    for (const call of toolCallItems) {
      onChunk({ type: 'response.output_item.added', output_index: outputIndex, item: { ...call, arguments: '' } });
      onChunk({ type: 'response.function_call_arguments.done', item_id: call.id, output_index: outputIndex, arguments: call.arguments });
      onChunk({ type: 'response.output_item.done', output_index: outputIndex, item: call });
      output.push(call);
      outputIndex += 1;
    }

    this.emitRoutedMetric(ctx, result.model || modelKey);
    this.logInjectLatency(start);

    await this.recordUsage(ctx, fullContent, result.usage, sessionId, {
      startedAt: new Date(start).toISOString(),
      durationMs: Date.now() - start,
      pathSuffix: '/responses',
      wireProtocol: 'openai-responses',
      requestModel: chatRequest.model,
    });

    onChunk({
      type: 'response.completed',
      response: {
        id,
        object: 'response',
        created_at: created,
        model: modelKey,
        status: 'completed',
        output,
        ...(responsesUsageOf(result.usage) === undefined ? {} : { usage: responsesUsageOf(result.usage) }),
      },
    });
  }

  /** Anthropic 流式完成尾段：文本按 token 流式，工具调用原子输出，usage 回收。 */
  private async streamAnthropicWith(ctx: ResolvedPipeline, chatRequest: ChatCompletionRequest, onChunk: (chunk: AnthropicStreamEvent) => void): Promise<void> {
    const start = Date.now();
    const sessionId = await this.beginProxyTurn(ctx, chatRequest);
    const messageId = `msg_${randomUUID()}`;
    const modelKey = ctx.modelKey;
    let fullContent = '';
    let textStarted = false;

    onChunk({
      type: 'message_start',
      message: {
        id: messageId,
        type: 'message',
        role: 'assistant',
        model: modelKey,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    });

    const result = await this.proxyService.streamChat(ctx.model, ctx.provider, ctx.messages, {
      onToken: (token) => {
        if (!textStarted) {
          textStarted = true;
          onChunk({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
        }
        fullContent += token;
        onChunk({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: token } });
      },
      maxTokens: chatRequest.max_tokens,
      temperature: chatRequest.temperature,
      topP: chatRequest.top_p,
      stop: chatRequest.stop,
      tools: chatRequest.tools,
      toolChoice: chatRequest.tool_choice,
    });

    if (textStarted) {
      onChunk({ type: 'content_block_stop', index: 0 });
    }

    let blockIndex = textStarted ? 1 : 0;
    for (const call of result.toolCalls ?? []) {
      onChunk({ type: 'content_block_start', index: blockIndex, content_block: { type: 'tool_use', id: call.id, name: call.name, input: {} } });
      onChunk({ type: 'content_block_delta', index: blockIndex, delta: { type: 'input_json_delta', partial_json: call.arguments } });
      onChunk({ type: 'content_block_stop', index: blockIndex });
      blockIndex += 1;
    }

    this.emitRoutedMetric(ctx, result.model || modelKey);
    this.logInjectLatency(start);

    await this.recordUsage(ctx, fullContent, result.usage, sessionId, {
      startedAt: new Date(start).toISOString(),
      durationMs: Date.now() - start,
      pathSuffix: '/messages',
      wireProtocol: 'anthropic-messages',
      requestModel: chatRequest.model,
    });

    onChunk({
      type: 'message_delta',
      delta: { stop_reason: anthropicStopReason(result.finishReason), stop_sequence: null },
      usage: anthropicUsageOf(result.usage) ?? { input_tokens: 0, output_tokens: 0 },
    });
    onChunk({ type: 'message_stop' });
  }

  /** 流式完成尾段：SSE 流式转发 + 路由度量 + usage 回收。 */
  private async streamWith(
    ctx: ResolvedPipeline,
    body: ChatCompletionRequest,
    onChunk: (chunk: ChatCompletionChunk) => void,
  ): Promise<void> {
    const start = Date.now();
    const sessionId = await this.beginProxyTurn(ctx, body);
    const id = `chatcmpl-${randomUUID()}`;
    const created = Math.floor(Date.now() / 1000);
    const modelKey = ctx.modelKey;

    let fullContent = '';

    const result = await this.proxyService.streamChat(ctx.model, ctx.provider, ctx.messages, {
      onToken: (token) => {
        fullContent += token;
        onChunk({
          id,
          object: 'chat.completion.chunk',
          created,
          model: modelKey,
          choices: [{ index: 0, delta: { content: token }, finish_reason: null }],
        });
      },
      onToolCall: (delta) => {
        onChunk({
          id,
          object: 'chat.completion.chunk',
          created,
          model: modelKey,
          choices: [{ index: 0, delta: { tool_calls: [delta] }, finish_reason: null }],
        });
      },
      maxTokens: body.max_tokens,
      temperature: body.temperature,
      topP: body.top_p,
      stop: body.stop,
      tools: body.tools,
      toolChoice: body.tool_choice,
    });

    // 结束 chunk（finish_reason 跟随上游，工具调用时为 tool_calls；usage 同帧下发）
    const streamUsage = result.usage === undefined ? undefined : chatCompletionsUsageOf(result.usage);
    onChunk({
      id,
      object: 'chat.completion.chunk',
      created,
      model: modelKey,
      choices: [{ index: 0, delta: {}, finish_reason: result.finishReason || 'stop' }],
      ...(streamUsage === undefined ? {} : { usage: streamUsage }),
    });

    this.emitRoutedMetric(ctx, result.model || modelKey);
    this.logInjectLatency(start);

    await this.recordUsage(ctx, fullContent, result.usage, sessionId, {
      startedAt: new Date(start).toISOString(),
      durationMs: Date.now() - start,
      pathSuffix: '/chat/completions',
      wireProtocol: 'chat-completions',
      requestModel: body.model,
    });
  }

  // ---- 流水线 1-5 ----

  private async resolvePipeline(agentApiKey: string, body: ChatCompletionRequest, provenance?: ConnectorProvenance): Promise<ResolvedPipeline> {
    // 1. 鉴权（外部 agent 直连：sk-agent- key → agentId）
    const auth = await this.agentApiKeyService.resolveAgentByKey(agentApiKey);
    if (!auth) {
      throw new UnauthorizedException('Invalid Agent API Key');
    }
    const agent = await this.findAgent(auth.agentId);
    if (!agent || agent.isActive === false) {
      throw new UnauthorizedException('Agent not found or inactive');
    }
    return this.buildPipeline(agent, auth.agentId, body, provenance);
  }

  /** Rock 中转流水线：connector key 已在 controller 解析出 employeeId，这里校验 ownership 后按 bot id 定位 agent。 */
  private async resolvePipelineByBotId(employeeId: string, agentBotId: string, body: ChatCompletionRequest, provenance?: ConnectorProvenance): Promise<ResolvedPipeline> {
    const ownedBotIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!ownedBotIds.includes(agentBotId)) {
      throw new ForbiddenException(`Employee '${employeeId}' does not own bot '${agentBotId}'`);
    }
    const agent = await this.findAgent(agentBotId);
    if (!agent || agent.isActive === false) {
      throw new UnauthorizedException('Agent not found or inactive');
    }
    return this.buildPipeline(agent, agentBotId, body, provenance);
  }

  /** Rock 专属助理按 slug 取 skill 全文（REQ-0109）：校验 bot ownership + slug ∈ agent 绑定池。 */
  async getSkillForBot(
    employeeId: string,
    agentBotId: string,
    slug: string,
  ): Promise<{ id: string; name: string; slug: string; content: string }> {
    const ownedBotIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!ownedBotIds.includes(agentBotId)) {
      throw new ForbiddenException(`Employee '${employeeId}' does not own bot '${agentBotId}'`);
    }
    const agent = await this.findAgent(agentBotId);
    if (!agent || agent.isActive === false) {
      throw new UnauthorizedException('Agent not found or inactive');
    }
    const boundSkillIds = new Set((agent.skills || []).map((id) => String(id).trim()).filter(Boolean));
    const skill = await this.skillModel.findOne({ slug, status: { $ne: 'disabled' } }).lean().exec();
    if (!skill || !boundSkillIds.has(String((skill as any).id || '').trim())) {
      throw new ForbiddenException(`Skill '${slug}' is not bound to bot '${agentBotId}'`);
    }
    return {
      id: String((skill as any).id || ''),
      name: String((skill as any).name || ''),
      slug: String((skill as any).slug || ''),
      content: String((skill as any).content || '').trim(),
    };
  }

  /** 渠道解析 → 额度校验 → 记忆+skill 注入 → 模型路由（鉴权与 agent 定位已由调用方完成）。 */
  private async buildPipeline(agent: AgentDocument, agentId: string, body: ChatCompletionRequest, provenance?: ConnectorProvenance): Promise<ResolvedPipeline> {
    const role = await this.agentRoleModel.findOne({ id: agent.roleId }).lean().exec();
    const roleCode = String(role?.code || '').trim();
    const tier = resolveRoleTier(roleCode);

    // 2. 渠道解析
    const provider = await this.resolveProvider(agent);

    // 3. 额度校验（B5：只告警不阻断）
    const quotaExceeded = await this.checkQuota(agentId, agent);

    // 4. 记忆 + skill 注入
    const { messages, degraded } = await this.injectContext(agent, roleCode, tier, body.messages);

    // 5. 模型路由
    const { model, modelKey, routingReason } = await this.routeModel(agent, tier, body.model);

    return {
      agent,
      agentId,
      roleCode,
      tier,
      provider,
      model,
      modelKey,
      messages,
      routingReason,
      quotaExceeded,
      memoryDegraded: degraded,
      ...provenance === undefined ? {} : { provenance },
    };
  }

  private async resolveProvider(agent: AgentDocument): Promise<ProviderDocument> {
    const providerId = String(agent.model?.providerId || '').trim();
    if (providerId) {
      const provider = await this.providerModel.findById(providerId).exec();
      if (provider && provider.status === 'active') return provider;
    }

    const providerName = String(agent.model?.provider || '').trim();
    const provider = await this.providerModel
      .findOne({ $or: [{ presetKey: providerName }, { name: providerName }], status: 'active' })
      .exec();
    if (!provider) {
      throw new HttpException('渠道不可用', HttpStatus.BAD_REQUEST);
    }
    return provider;
  }

  private async routeModel(
    agent: AgentDocument,
    tier: RoleTier,
    requestModel?: string,
  ): Promise<{ model: ModelRegistryDocument; modelKey: string; routingReason: string }> {
    const routingConfig = this.getLlmConfig(agent).routing || {};

    let modelKey: string;
    let routingReason: string;

    const allowOverride = routingConfig.allowOverride !== false;
    const tierLevel = TIER_LEVEL[tier];
    const tierModel = routingConfig.tiers?.[tierLevel]?.modelId;

    if (requestModel && requestModel !== RELAY_PLACEHOLDER_MODEL && allowOverride) {
      modelKey = requestModel;
      routingReason = 'explicit_override';
    } else if (tierModel) {
      modelKey = tierModel;
      routingReason = `tier_default(${tierLevel})`;
    } else {
      modelKey = String(agent.model?.id || agent.model?.model || '').trim();
      routingReason = 'agent_bound';
    }

    if (!modelKey) {
      throw new HttpException('未配置模型', HttpStatus.BAD_REQUEST);
    }

    const model = await this.resolveModel(agent, modelKey);
    if (!model || model.status === 'disabled') {
      throw new HttpException(`模型不可用: ${modelKey}`, HttpStatus.BAD_REQUEST);
    }

    return { model, modelKey, routingReason };
  }

  /**
   * 解析模型路由目标。
   *
   * `modelKey` 可能是全局唯一 id（`{provider}/{model}`，如 `deepseek/deepseek-flash`），
   * 也可能是裸上游模型名。必须**先按 id 精确匹配**，否则 `$or` 会误命中第三方渠道里
   * `model` 字段本身带 `provider/` 前缀的条目（如 tencent-tokenhub 的 `deepseek/deepseek-flash`），
   * 导致把带渠道前缀的模型名透传给官方渠道上游。
   * 裸名兜底时约束在 agent 绑定的 provider 下，避免跨渠道同名歧义。
   */
  private async resolveModel(agent: AgentDocument, modelKey: string): Promise<ModelRegistryDocument | null> {
    const byId = await this.modelRegistryModel.findOne({ id: modelKey }).exec();
    if (byId) return byId;

    const providerScope = String(agent.model?.provider || '').trim().toLowerCase();
    if (providerScope) {
      const byProviderModel = await this.modelRegistryModel
        .findOne({ provider: providerScope, model: modelKey })
        .exec();
      if (byProviderModel) return byProviderModel;
    }

    return this.modelRegistryModel.findOne({ model: modelKey }).exec();
  }

  private async checkQuota(agentId: string, agent: AgentDocument): Promise<boolean> {
    const quota = this.getLlmConfig(agent).quota || {};
    const dailyLimit = Number(quota.dailyCostLimitUsd || 0);
    const monthlyLimit = Number(quota.monthlyCostLimitUsd || 0);
    if (!dailyLimit && !monthlyLimit) return false;

    const now = new Date();
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [dayCost, monthCost] = await Promise.all([
      this.sumCost(agentId, dayStart, now),
      this.sumCost(agentId, monthStart, now),
    ]);

    const exceeded = (dailyLimit > 0 && dayCost >= dailyLimit) || (monthlyLimit > 0 && monthCost >= monthlyLimit);
    if (exceeded) {
      await this.emitQuotaExceeded(agentId, { dayCost, monthCost, dailyLimit, monthlyLimit });
    }
    return exceeded;
  }

  private async sumCost(agentId: string, from: Date, to: Date): Promise<number> {
    const [row] = await this.agentMessageModel.aggregate([
      {
        $match: {
          agentId,
          role: 'assistant',
          createdAt: { $gte: from, $lte: to },
          cost: { $exists: true, $ne: null },
        },
      },
      { $group: { _id: null, total: { $sum: '$cost' } } },
    ]);
    return Number(row?.total || 0);
  }

  private async injectContext(
    agent: AgentDocument,
    roleCode: string,
    tier: RoleTier,
    messages: ChatCompletionMessage[],
  ): Promise<{ messages: ChatCompletionMessage[]; degraded: boolean }> {
    const identityBlock = this.renderIdentityBlock(agent, roleCode);
    const skillBlock = await this.renderSkillBlock(agent);

    let memoryBlock = '';
    let degraded = false;
    try {
      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
      const query = this.extractText(lastUser?.content) || '';
      const scopes: MemoryScope[] = [{ type: 'self', id: String(agent.id || agent._id || '') }];
      const tiers: MemoryTier[] = ['core', 'semantic', 'episodic'];

      const recall = await this.memoryRouter.recall({
        agentId: String(agent.id || agent._id || ''),
        scopes,
        tiers,
        query,
        keywords: this.splitKeywords(query),
        topK: 5,
        maxTokens: 600,
        roleTier: tier,
      });

      degraded = recall.degraded;
      if (!degraded && recall.hits.length) {
        memoryBlock = this.renderMemoryBlock(recall.hits);
      }
    } catch (error) {
      degraded = true;
      this.logger.warn(`Memory injection failed: ${this.errMsg(error)}`);
    }

    const prefix = [identityBlock, skillBlock, memoryBlock].filter(Boolean).join('\n\n');
    const normalized = messages.map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.tool_call_id === undefined ? {} : { tool_call_id: m.tool_call_id }),
      ...(m.tool_calls === undefined ? {} : { tool_calls: m.tool_calls }),
      ...(m.reasoning_content === undefined ? {} : { reasoning_content: m.reasoning_content }),
    }));

    if (prefix) {
      const systemIndex = normalized.findIndex((m) => m.role === 'system');
      if (systemIndex >= 0) {
        const original = this.extractText(normalized[systemIndex].content);
        normalized[systemIndex].content = `${prefix}\n\n${original}`;
      } else {
        normalized.unshift({ role: 'system', content: prefix });
      }
    }

    return { messages: normalized, degraded };
  }

  /**
   * 该 agent 的 skill 注入块，两层：
   * - `[技能·默认激活]`：`Agent.defaultActiveSkillIds` 的全文（常驻注入，正文受 `SKILL_CONTENT_MAX_INJECT_LENGTH` 截断）。
   * - `[技能·目录]`：`Agent.skills` 绑定池的摘要（slug/name/description/tags，不含全文），供 LLM 用 skill 检索工具按需取全文。
   * 只注入 active 的 skill。
   */
  private async renderSkillBlock(agent: AgentDocument): Promise<string> {
    const boundSkillIds = (agent.skills || []).map((id) => String(id).trim()).filter(Boolean);
    if (!boundSkillIds.length) return '';

    const defaultActiveIds = (agent.defaultActiveSkillIds || [])
      .map((id) => String(id).trim())
      .filter(Boolean);

    const skills = await this.skillModel
      .find({ status: { $ne: 'disabled' }, id: { $in: boundSkillIds } })
      .select({ id: 1, name: 1, slug: 1, description: 1, tags: 1, content: 1 })
      .lean()
      .exec();

    const skillById = new Map(skills.map((skill) => [String((skill as any).id || '').trim(), skill]));
    const blocks: string[] = [];

    const activeLines = ['[技能·默认激活]'];
    for (const id of defaultActiveIds) {
      const skill = skillById.get(id);
      if (!skill) continue;
      const content = String((skill as any).content || '').trim();
      if (!content) continue;
      const capped = content.length > SKILL_CONTENT_MAX_INJECT_LENGTH
        ? `${content.slice(0, SKILL_CONTENT_MAX_INJECT_LENGTH)}\n…（内容过长已截断）`
        : content;
      activeLines.push(`### ${(skill as any).name}\n${capped}`);
    }
    if (activeLines.length > 1) blocks.push(activeLines.join('\n'));

    const catalogLines = ['[技能·目录]'];
    for (const id of boundSkillIds) {
      const skill = skillById.get(id);
      if (!skill) continue;
      const name = String((skill as any).name || '');
      const slug = String((skill as any).slug || '');
      const description = String((skill as any).description || '');
      const tags = Array.isArray((skill as any).tags) ? (skill as any).tags.join(',') : '';
      catalogLines.push(`- ${slug} | ${name} | ${description}${tags ? ` | tags: ${tags}` : ''}`);
    }
    if (catalogLines.length > 1) blocks.push(catalogLines.join('\n'));

    return blocks.join('\n\n');
  }

  private renderIdentityBlock(agent: AgentDocument, roleCode: string): string {
    const systemPrompt = String(agent.systemPrompt || '').trim();
    const identity = systemPrompt || `我是 ${agent.name}，角色 ${roleCode || 'unknown'}。`;
    return [`[记忆·身份内核 v1]`, identity].join('\n');
  }

  private renderMemoryBlock(hits: Array<{ record: { kind?: string; provenance?: { refId?: string; runId?: string; source?: string } }; score: number; content?: string }>): string {
    const lines = ['[记忆·相关经验]'];
    hits.forEach((hit, index) => {
      const content = String(hit.content || '').trim();
      if (!content) return;
      const kind = hit.record?.kind || 'fact';
      const refId = hit.record?.provenance?.refId || hit.record?.provenance?.runId || '';
      const source = refId ? `，来源 ${refId}` : '';
      lines.push(`${index + 1}. (${kind}, ${hit.score.toFixed(2)}${source}) ${content}`);
    });
    return lines.length > 1 ? lines.join('\n') : '';
  }

  // ---- 步骤 7 usage 回收 + 可观测 ----

  private async recordUsage(
    ctx: ResolvedPipeline,
    content: string,
    usage: ProxyChatUsage | undefined,
    sessionId: string,
    llmMeta?: LlmLogMeta,
  ): Promise<void> {
    const cost = await this.computeCost(ctx, usage);
    const messageId = randomUUID();
    await this.agentMessageModel.create({
      id: messageId,
      runId: `proxy-${randomUUID()}`,
      agentId: ctx.agentId,
      sessionId,
      role: 'assistant',
      sequence: 0,
      content,
      status: 'completed',
      modelID: ctx.model.id,
      providerID: String(ctx.provider._id),
      tokens: usage ? recordedTokensOf(usage) : undefined,
      cost,
      metadata: {
        source: 'llm-proxy',
        routingReason: ctx.routingReason,
        memoryDegraded: ctx.memoryDegraded,
        ...ctx.provenance?.relayed ? { provenance: ctx.provenance } : {},
      },
      timestamp: new Date(),
    } as unknown as AgentMessage);
    await this.appendMessageId(sessionId, messageId);
    if (llmMeta) {
      await this.llmLogService.record({
        startedAt: llmMeta.startedAt,
        durationMs: llmMeta.durationMs,
        agentId: ctx.agentId,
        agentBotId: ctx.provenance?.agentBotId ?? ctx.agentId,
        botName: ctx.agent.name,
        employeeId: ctx.provenance?.employeeId,
        connectorClientId: ctx.provenance?.connectorClientId,
        relayed: ctx.provenance?.relayed ?? false,
        wireProtocol: llmMeta.wireProtocol,
        pathSuffix: llmMeta.pathSuffix,
        rockSessionId: ctx.provenance?.rockSessionId ?? sessionId,
        toolSessionId: ctx.provenance?.toolSessionId,
        requestModel: llmMeta.requestModel,
        mappedModel: ctx.provenance?.relayed ? RELAY_PLACEHOLDER_MODEL : ctx.modelKey,
        boundModel: ctx.modelKey,
        status: 200,
        success: true,
        tokens: usage ? recordedTokensOf(usage) : undefined,
        cost,
        routingReason: ctx.routingReason,
        memoryDegraded: ctx.memoryDegraded,
      });
    }
  }

  /** 转发前：解析/生成 sessionId、确保 session 存在、落 user 消息。返回本次会话 id。 */
  private async beginProxyTurn(ctx: ResolvedPipeline, body: ChatCompletionRequest): Promise<string> {
    const sessionId = this.resolveSessionId(body, ctx.provenance);
    const userContent = this.extractLastUserContent(body.messages);
    await this.ensureProxySession(sessionId, ctx.agentId, this.deriveSessionTitle(userContent));
    if (userContent) {
      const messageId = randomUUID();
      await this.agentMessageModel.create({
        id: messageId,
        runId: `proxy-${randomUUID()}`,
        agentId: ctx.agentId,
        sessionId,
        role: 'user',
        sequence: 0,
        content: userContent,
        status: 'completed',
        metadata: { source: 'llm-proxy' },
        timestamp: new Date(),
      } as unknown as AgentMessage);
      await this.appendMessageId(sessionId, messageId);
    }
    return sessionId;
  }

  private resolveSessionId(body: ChatCompletionRequest, provenance?: ConnectorProvenance): string {
    // 优先用 Rock 中转透传的 DSH 会话 id（`x-rock-session-id`），保证任务级调用归并到同一会话。
    const rockSessionId = String(provenance?.rockSessionId ?? '').trim();
    if (rockSessionId) return rockSessionId;
    const requested = String(body.sessionId ?? '').trim();
    return requested || `bot-${randomUUID()}`;
  }

  private extractLastUserContent(messages: ChatCompletionMessage[]): string {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    return lastUser ? this.extractText(lastUser.content).trim() : '';
  }

  private deriveSessionTitle(userContent: string): string {
    const firstLine = userContent.split('\n').map((line) => line.trim()).find(Boolean) || '';
    return firstLine ? firstLine.slice(0, 60) : 'LLM Proxy 会话';
  }

  private async ensureProxySession(sessionId: string, agentId: string, title: string): Promise<void> {
    await this.agentSessionModel
      .findOneAndUpdate(
        { id: sessionId },
        {
          $setOnInsert: {
            id: sessionId,
            sessionType: 'chat',
            ownerType: 'agent',
            ownerId: agentId,
            title,
            status: 'active',
            runIds: [],
            memoIds: [],
            messageIds: [],
            metadata: { source: 'llm-proxy' },
          },
          $set: { lastActiveAt: new Date() },
        },
        { upsert: true },
      )
      .exec();
  }

  private async appendMessageId(sessionId: string, messageId: string): Promise<void> {
    await this.agentSessionModel
      .updateOne(
        { id: sessionId },
        { $push: { messageIds: messageId }, $set: { lastActiveAt: new Date() } },
      )
      .exec();
  }

  private async computeCost(ctx: ResolvedPipeline, usage?: ProxyChatUsage): Promise<number | undefined> {
    if (!usage) return undefined;
    const providerName = ctx.model.provider || ctx.model.category || '';
    const pricing = await this.modelPricingService.getPricing(providerName, ctx.model.model);
    if (!pricing) return undefined;
    // 计价按聚合 prompt 口径（缓存命中部分也是计费输入），缓存明细只用于展示/统计。
    return this.modelPricingService.calculateCost(pricing, {
      input: usage.promptTokens,
      output: usage.completionTokens,
    });
  }

  private emitRoutedMetric(ctx: ResolvedPipeline, routedModel: string): void {
    this.logger.log(
      `[llm.routed] agent=${ctx.agentId} requested=${ctx.modelKey} routed=${routedModel} reason=${ctx.routingReason}`,
    );
  }

  private logInjectLatency(start: number): void {
    this.logger.log(`[memory.inject.latency] pipeline=${Date.now() - start}ms`);
  }

  private async emitQuotaExceeded(
    agentId: string,
    detail: { dayCost: number; monthCost: number; dailyLimit: number; monthlyLimit: number },
  ): Promise<void> {
    const event = buildMessageCenterEvent({
      eventType: 'agent.cost.exceeded',
      source: MESSAGE_CENTER_EVENT_SOURCE_AGENTS,
      data: {
        messageType: 'system_alert',
        title: 'Agent 额度超限（软告警）',
        content: `Agent ${agentId} 成本超限：日 ${detail.dayCost.toFixed(4)}/${detail.dailyLimit || '—'}$，月 ${detail.monthCost.toFixed(4)}/${detail.monthlyLimit || '—'}$。`,
        bizKey: `agent-cost-exceeded:${agentId}:${Date.now()}`,
        priority: 'normal',
        extra: detail,
      },
    });
    try {
      await this.messageBus.publish('message-center.events', { payload: event });
    } catch (error) {
      this.logger.warn(`Publish agent.cost.exceeded event failed: ${this.errMsg(error)}`);
    }
  }

  // ---- 工具 ----

  private getLlmConfig(agent: AgentDocument): {
    routing?: { enabled?: boolean; allowOverride?: boolean; tiers?: Record<string, { providerId?: string; modelId?: string }> };
    quota?: { dailyCostLimitUsd?: number; monthlyCostLimitUsd?: number; overQuotaAction?: string };
  } {
    const config = (agent.config || {}) as Record<string, unknown>;
    return (config.llm || {}) as {
      routing?: { enabled?: boolean; allowOverride?: boolean; tiers?: Record<string, { providerId?: string; modelId?: string }> };
      quota?: { dailyCostLimitUsd?: number; monthlyCostLimitUsd?: number; overQuotaAction?: string };
    };
  }

  private async findAgent(agentId: string): Promise<AgentDocument | null> {
    const normalized = String(agentId || '').trim();
    if (!normalized) return null;
    return this.agentModel.findOne({ $or: [{ _id: normalized }, { id: normalized }] }).exec();
  }

  private extractText(content: unknown): string {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text || '') : ''))
        .filter(Boolean)
        .join('\n');
    }
    return '';
  }

  private splitKeywords(query: string): string[] {
    return String(query || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
  }

  private errMsg(error: unknown): string {
    return error instanceof Error ? error.message : String(error || 'unknown');
  }
}

/** 落库 tokens 口径：input 为不含缓存的输入，cacheRead/cacheWrite 单列（与 runtime 持久化一致）。 */
function recordedTokensOf(usage: ProxyChatUsage): {
  input: number;
  output: number;
  total: number;
  cacheRead?: number;
  cacheWrite?: number;
} {
  const cacheRead = usage.cachedTokens ?? 0;
  const cacheWrite = usage.cacheWriteTokens ?? 0;
  return {
    input: Math.max(0, usage.promptTokens - cacheRead - cacheWrite),
    output: usage.completionTokens,
    total: usage.totalTokens,
    ...(cacheRead > 0 ? { cacheRead } : {}),
    ...(cacheWrite > 0 ? { cacheWrite } : {}),
  };
}

/**
 * 把 ProxyChatUsage 映射为 OpenAI Chat Completions 口径。
 * @param usage - 聚合 prompt 口径的内部 usage。
 * @returns chat/completions 的 usage 对象（缓存命中走 `prompt_tokens_details.cached_tokens`）。
 */
function chatCompletionsUsageOf(usage: ProxyChatUsage): ChatCompletionUsage {
  return {
    prompt_tokens: usage.promptTokens,
    completion_tokens: usage.completionTokens,
    total_tokens: usage.totalTokens,
    ...(usage.cachedTokens === undefined
      ? {}
      : { prompt_tokens_details: { cached_tokens: usage.cachedTokens } }),
  };
}

/**
 * 把 ProxyChatUsage 映射为 OpenAI Responses 口径。
 * @param usage - 聚合 prompt 口径的内部 usage。
 * @returns Responses 的 usage 对象（缓存命中走 `input_tokens_details.cached_tokens`）。
 */
function responsesUsageOf(usage?: ProxyChatUsage): ResponsesUsage | undefined {
  return usage === undefined
    ? undefined
    : {
        input_tokens: usage.promptTokens,
        output_tokens: usage.completionTokens,
        total_tokens: usage.totalTokens,
        ...(usage.cachedTokens === undefined
          ? {}
          : { input_tokens_details: { cached_tokens: usage.cachedTokens } }),
      };
}

/** 拍平 Responses content parts 为纯文本。 */
function flattenResponsesContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part !== null && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

/**
 * Responses 请求 → 内部 chat 请求（含工具往返翻译）。
 * `function_call` → assistant tool_calls（连续多条合并为单条消息，对应并行工具调用）；
 * `function_call_output` → tool role。
 */
function responsesToChatRequest(body: ResponsesRequest): ChatCompletionRequest {
  const messages: ChatCompletionMessage[] = [];
  if (body.instructions !== undefined && body.instructions.trim().length > 0) {
    messages.push({ role: 'system', content: body.instructions });
  }
  const input = body.input;
  let index = 0;
  while (index < input.length) {
    const item = input[index];
    if (typeof item === 'string') {
      messages.push({ role: 'user', content: item });
      index += 1;
      continue;
    }
    const inputItem = item as ResponsesInputItem;
    if (inputItem.type === 'function_call') {
      // codex 并行工具调用会连续下发多条 function_call，必须合并进同一条
      // assistant 消息，否则上游会因「tool_calls 后未紧跟 tool 结果」拒绝。
      const toolCalls: ChatCompletionToolCall[] = [];
      while (index < input.length) {
        const candidate = input[index];
        if (typeof candidate !== 'object' || (candidate as ResponsesInputItem).type !== 'function_call') break;
        const call = candidate as ResponsesFunctionCall;
        toolCalls.push({
          id: call.call_id || call.id || '',
          type: 'function',
          function: { name: call.name, arguments: call.arguments },
        });
        index += 1;
      }
      messages.push({ role: 'assistant', content: null, reasoning_content: '', tool_calls: toolCalls });
      continue;
    }
    switch (inputItem.type) {
      case 'message': {
        const msg = inputItem as ResponsesInputMessage;
        const role = msg.role === 'developer' ? 'system' : msg.role;
        messages.push({ role, content: flattenResponsesContent(msg.content) });
        break;
      }
      case 'function_call_output': {
        const output = inputItem as ResponsesFunctionCallOutput;
        messages.push({ role: 'tool', tool_call_id: output.call_id, content: output.output });
        break;
      }
      default:
        break;
    }
    index += 1;
  }
  return {
    ...(body.model === undefined ? {} : { model: body.model }),
    messages,
    ...(body.sessionId === undefined ? {} : { sessionId: body.sessionId }),
    ...(body.max_output_tokens === undefined ? {} : { max_tokens: body.max_output_tokens }),
    ...(body.temperature === undefined ? {} : { temperature: body.temperature }),
    ...(body.top_p === undefined ? {} : { top_p: body.top_p }),
    ...(body.tools === undefined || body.tools.length === 0
      ? {}
      : { tools: responsesToolsToChatTools(body.tools) }),
  };
}

/** 把 Responses tools 透传为上游 function tools：只保留 function，递归展开 namespace，跳过 web_search 等。 */
function responsesToolsToChatTools(tools: ResponsesTool[]): ChatCompletionTool[] {
  const out: ChatCompletionTool[] = [];
  const walk = (list: ResponsesTool[]): void => {
    for (const tool of list) {
      if (tool.type === 'function' && typeof tool.name === 'string' && tool.name.length > 0) {
        out.push({
          type: 'function',
          function: {
            name: tool.name,
            ...(tool.description === undefined ? {} : { description: tool.description }),
            ...(tool.parameters === undefined ? {} : { parameters: tool.parameters }),
          },
        });
      } else if (tool.type === 'namespace' && Array.isArray(tool.tools)) {
        walk(tool.tools);
      }
      // 跳过 web_search / custom / 未知类型
    }
  };
  walk(tools);
  return out;
}

/** 把 ProxyChatResult 映射为 Responses 非流式响应。 */
function chatResultToResponses(result: ProxyChatResult, modelKey: string, usage?: ResponsesUsage): ResponsesResponse {
  const output: ResponsesOutputItem[] = [];
  if (result.content !== undefined && result.content.trim().length > 0) {
    output.push({ type: 'message', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text: result.content, annotations: [] }] });
  }
  for (const call of result.toolCalls ?? []) {
    output.push({ type: 'function_call', id: call.id, status: 'completed', call_id: call.id, name: call.name, arguments: call.arguments });
  }
  return {
    id: `resp_${randomUUID()}`,
    object: 'response',
    created_at: Math.floor(Date.now() / 1000),
    model: result.model || modelKey,
    output,
    ...(usage === undefined ? {} : { usage }),
  };
}

/**
 * 把 ProxyChatUsage 映射为 Anthropic Messages 口径。
 *
 * Anthropic 的 `input_tokens` 不含缓存读写，缓存命中/写入各自独立成字段；
 * 内部 usage 的 promptTokens 是聚合值，这里减掉缓存部分才是 Anthropic 的 input_tokens。
 * @param usage - 聚合 prompt 口径的内部 usage。
 * @returns Anthropic usage（缓存字段仅在非 0 时出现）。
 */
function anthropicUsageOf(usage?: ProxyChatUsage): AnthropicUsage | undefined {
  if (usage === undefined) return undefined;
  const cacheRead = usage.cachedTokens ?? 0;
  const cacheWrite = usage.cacheWriteTokens ?? 0;
  return {
    input_tokens: Math.max(0, usage.promptTokens - cacheRead - cacheWrite),
    output_tokens: usage.completionTokens,
    ...(cacheRead > 0 ? { cache_read_input_tokens: cacheRead } : {}),
    ...(cacheWrite > 0 ? { cache_creation_input_tokens: cacheWrite } : {}),
  };
}

/** 把内部 finish_reason 映射为 Anthropic stop_reason。 */
function anthropicStopReason(finishReason: string | null): string | null {
  switch (finishReason) {
    case 'stop': return 'end_turn';
    case 'tool_calls': return 'tool_use';
    case 'length': return 'max_tokens';
    default: return 'end_turn';
  }
}

/** 拍平 Anthropic tool_result content 为纯文本。 */
function anthropicToolResultText(content: AnthropicToolResultBlock['content']): string {
  if (typeof content === 'string') return content;
  return content
    .map((block) => (block !== null && typeof block === 'object' && 'text' in block ? String((block as { text?: unknown }).text ?? '') : ''))
    .filter(Boolean)
    .join('\n');
}

/** Anthropic content（字符串或块数组）归一化为块数组。 */
function anthropicBlocksOf(content: AnthropicMessage['content']): AnthropicContentBlock[] {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  return content;
}

/** 单条 Anthropic 消息 → 内部 chat 消息（tool_result 拆成 tool role）。 */
function anthropicMessageToChatMessages(msg: AnthropicMessage): ChatCompletionMessage[] {
  const blocks = anthropicBlocksOf(msg.content);
  if (msg.role === 'assistant') {
    const text = blocks
      .filter((block): block is AnthropicTextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');
    const toolCalls = blocks
      .filter((block): block is AnthropicToolUseBlock => block.type === 'tool_use')
      .map((block) => ({
        id: block.id,
        type: 'function' as const,
        function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) },
      }));
    return [{
      role: 'assistant',
      content: text.length > 0 ? text : null,
      ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
    }];
  }

  const out: ChatCompletionMessage[] = [];
  let textParts: string[] = [];
  const flushText = (): void => {
    if (textParts.length > 0) {
      out.push({ role: 'user', content: textParts.join('') });
      textParts = [];
    }
  };
  for (const block of blocks) {
    if (block.type === 'tool_result') {
      flushText();
      const toolResult = block as AnthropicToolResultBlock;
      out.push({ role: 'tool', tool_call_id: toolResult.tool_use_id, content: anthropicToolResultText(toolResult.content) });
    } else if (block.type === 'text') {
      textParts.push((block as AnthropicTextBlock).text);
    }
  }
  flushText();
  return out;
}

/** 把 Anthropic tools 透传为上游 function tools：`input_schema` → `parameters`。 */
function anthropicToolsToChatTools(tools: AnthropicTool[]): ChatCompletionTool[] {
  return tools
    .filter((tool) => typeof tool.name === 'string' && tool.name.length > 0)
    .map((tool) => ({
      type: 'function' as const,
      function: {
        name: tool.name,
        ...(tool.description === undefined ? {} : { description: tool.description }),
        ...(tool.input_schema === undefined ? {} : { parameters: tool.input_schema }),
      },
    }));
}

/**
 * Anthropic Messages 请求 → 内部 chat 请求（含工具往返翻译）。
 * 顶层 `system` → system role；`text`/`tool_use`/`tool_result` 块 → user / assistant(tool_calls) / tool。
 */
export function anthropicToChatRequest(body: AnthropicRequest): ChatCompletionRequest {
  const messages: ChatCompletionMessage[] = [];
  if (body.system !== undefined) {
    const systemText = typeof body.system === 'string'
      ? body.system
      : (body.system as Array<{ type: 'text'; text: string }>).map((block) => block.text ?? '').join('\n');
    if (systemText.trim().length > 0) {
      messages.push({ role: 'system', content: systemText });
    }
  }
  for (const msg of body.messages) {
    messages.push(...anthropicMessageToChatMessages(msg));
  }
  return {
    ...(body.model === undefined ? {} : { model: body.model }),
    messages,
    ...(body.sessionId === undefined ? {} : { sessionId: body.sessionId }),
    ...(body.max_tokens === undefined ? {} : { max_tokens: body.max_tokens }),
    ...(body.temperature === undefined ? {} : { temperature: body.temperature }),
    ...(body.top_p === undefined ? {} : { top_p: body.top_p }),
    ...(body.stop_sequences === undefined || body.stop_sequences.length === 0 ? {} : { stop: body.stop_sequences }),
    ...(body.tools === undefined || body.tools.length === 0 ? {} : { tools: anthropicToolsToChatTools(body.tools) }),
  };
}

/** 把 ProxyChatResult 映射为 Anthropic Messages 非流式响应。 */
export function chatResultToAnthropic(result: ProxyChatResult, modelKey: string, usage?: AnthropicUsage): AnthropicResponse {
  const content: AnthropicContentBlock[] = [];
  if (result.content !== undefined && result.content.trim().length > 0) {
    content.push({ type: 'text', text: result.content });
  }
  for (const call of result.toolCalls ?? []) {
    let input: unknown = {};
    try {
      input = JSON.parse(call.arguments || '{}');
    } catch {
      input = { _raw: call.arguments };
    }
    content.push({ type: 'tool_use', id: call.id, name: call.name, input });
  }
  return {
    id: `msg_${randomUUID()}`,
    type: 'message',
    role: 'assistant',
    model: result.model || modelKey,
    content,
    stop_reason: anthropicStopReason(result.finishReason),
    ...(usage === undefined ? {} : { usage }),
  };
}
