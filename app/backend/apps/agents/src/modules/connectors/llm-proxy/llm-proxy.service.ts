import { Inject, Injectable, Logger, UnauthorizedException, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../../schemas/agent-role.schema';
import { Provider, ProviderDocument } from '../../../schemas/provider.schema';
import { ModelRegistry, ModelRegistryDocument } from '../../../schemas/model-registry.schema';
import { AgentMessage, AgentMessageDocument } from '../../../schemas/agent-message.schema';
import { AgentPart, AgentPartDocument } from '../../../schemas/agent-part.schema';
import { AgentSession, AgentSessionDocument } from '../../../schemas/agent-session.schema';
import { Skill, SkillDocument } from '../../../schemas/agent-skill.schema';
import { AgentApiKeyService } from '../../agent-api-keys/agent-api-key.service';
import { MemoryRouterService } from '../../memory/memory-router.service';
import { MemoryScope, MemoryTier } from '../../memory/contracts/memory-provider.interface';
import { ProxyService, type ProxyChatResult, type ProxyChatUsage, type ProxyPassthroughResult } from '../../proxy';
import { ModelPricingService } from '../../models/model-pricing.service';
import { SeatClaimService } from '../seat-claim/seat-claim.service';
import { botIdentityContentHash, botIdentityDisplayName, botIdentitySlug, buildBotIdentitySkillMarkdown } from '../../skills/bot-identity.util';
import { LlmLogService } from '../../llm-logs/llm-log.service';
import { SKILL_CONTENT_MAX_INJECT_LENGTH } from '../../agents/agent.constants';
import {
  buildMessageCenterEvent,
  MESSAGE_BUS,
  MESSAGE_CENTER_EVENT_SOURCE_AGENTS,
  type MessageBus,
} from '@libs/infra';
import { WireProtocol } from '@libs/contracts';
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

/** bot 级「部署到执行 Agent」skill 清单项（GET /v1/bots/:agentBotId/deploy-skills）。 */
export interface DeploySkillPayload {
  slug: string;
  name: string;
  description: string;
  contentHash?: string;
  markdown: string;
}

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

/** 全协议直通流水线：鉴权/额度/路由保留，跳过 chat 格式的记忆注入与翻译。 */
interface PassthroughPipeline {
  agent: AgentDocument;
  agentId: string;
  provider: ProviderDocument;
  model: ModelRegistryDocument;
  modelKey: string;
  routingReason: string;
  quotaExceeded: boolean;
  protocol: WireProtocol;
  provenance?: ConnectorProvenance;
}

/** 非流式直通结果：控制器据此转发原始 body 或上游错误。 */
export interface PassthroughCompleteResult {
  ok: boolean;
  status: number;
  rawBody: string;
}

/** 流式直通结果：原始 SSE 已通过 onChunk 透传，这里只带上游错误信息。 */
export interface PassthroughStreamResult {
  ok: boolean;
  status: number;
  rawErrorText: string;
}

/** 一次直通请求解析出的会话/轮上下文（relay 路径带 turn，供 user/assistant 轨迹重建）。 */
interface PassthroughTurnContext {
  sessionId: string;
  /** relay 路径（`relaySource==='llm-relay'`）时为本轮 user-turn 号；其余路径为 undefined。 */
  turn?: number;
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
    @InjectModel(AgentPart.name) private readonly agentPartModel: Model<AgentPartDocument>,
    @InjectModel(AgentSession.name) private readonly agentSessionModel: Model<AgentSessionDocument>,
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    @Inject(MESSAGE_BUS) private readonly messageBus: MessageBus,
    private readonly llmLogService: LlmLogService,
  ) {}

  // ===== 全协议直通（passthrough）=====
  // 入站协议与上游协议一致时零翻译透传，不再经过 responsesToChatRequest / anthropicToChatRequest。
  // 鉴权/额度/模型路由保留；usage/session 落库按协议从原始响应回收（REQ-0128）。

  /** 非流式直通（chat-completions，agent key 直连）。 */
  async complete(agentApiKey: string, body: ChatCompletionRequest, provenance?: ConnectorProvenance): Promise<PassthroughCompleteResult> {
    const ctx = await this.resolvePassthroughPipeline(agentApiKey, 'chat-completions', body, provenance);
    return this.passthroughComplete(ctx, body as unknown as Record<string, unknown>, '/chat/completions', body.model);
  }

  /** 非流式直通（chat-completions，Rock 中转）。 */
  async completeForBot(employeeId: string, agentBotId: string, body: ChatCompletionRequest, provenance?: ConnectorProvenance): Promise<PassthroughCompleteResult> {
    const ctx = await this.resolvePassthroughPipelineByBotId(employeeId, agentBotId, 'chat-completions', body, provenance);
    return this.passthroughComplete(ctx, body as unknown as Record<string, unknown>, '/chat/completions', body.model);
  }

  /** 非流式直通（openai-responses，agent key 直连）。 */
  async completeResponses(agentApiKey: string, body: ResponsesRequest, provenance?: ConnectorProvenance): Promise<PassthroughCompleteResult> {
    const ctx = await this.resolvePassthroughPipeline(agentApiKey, 'openai-responses', body, provenance);
    return this.passthroughComplete(ctx, body as unknown as Record<string, unknown>, '/responses', body.model);
  }

  /** 非流式直通（openai-responses，Rock 中转）。 */
  async completeForBotResponses(employeeId: string, agentBotId: string, body: ResponsesRequest, provenance?: ConnectorProvenance): Promise<PassthroughCompleteResult> {
    const ctx = await this.resolvePassthroughPipelineByBotId(employeeId, agentBotId, 'openai-responses', body, provenance);
    return this.passthroughComplete(ctx, body as unknown as Record<string, unknown>, '/responses', body.model);
  }

  /** 非流式直通（anthropic-messages，Rock 中转）。 */
  async completeForBotAnthropic(employeeId: string, agentBotId: string, body: AnthropicRequest, provenance?: ConnectorProvenance): Promise<PassthroughCompleteResult> {
    const ctx = await this.resolvePassthroughPipelineByBotId(employeeId, agentBotId, 'anthropic-messages', body, provenance);
    return this.passthroughComplete(ctx, body as unknown as Record<string, unknown>, '/messages', body.model);
  }

  /** 流式直通（chat-completions，agent key 直连）。 */
  async stream(agentApiKey: string, body: ChatCompletionRequest, provenance: ConnectorProvenance | undefined, onChunk: (chunk: Uint8Array) => void, signal?: AbortSignal): Promise<PassthroughStreamResult> {
    const ctx = await this.resolvePassthroughPipeline(agentApiKey, 'chat-completions', body, provenance);
    return this.passthroughStream(ctx, body as unknown as Record<string, unknown>, '/chat/completions', body.model, signal, onChunk);
  }

  /** 流式直通（chat-completions，Rock 中转）。 */
  async streamForBot(employeeId: string, agentBotId: string, body: ChatCompletionRequest, provenance: ConnectorProvenance | undefined, onChunk: (chunk: Uint8Array) => void, signal?: AbortSignal): Promise<PassthroughStreamResult> {
    const ctx = await this.resolvePassthroughPipelineByBotId(employeeId, agentBotId, 'chat-completions', body, provenance);
    return this.passthroughStream(ctx, body as unknown as Record<string, unknown>, '/chat/completions', body.model, signal, onChunk);
  }

  /** 流式直通（openai-responses，agent key 直连）。 */
  async streamResponses(agentApiKey: string, body: ResponsesRequest, provenance: ConnectorProvenance | undefined, onChunk: (chunk: Uint8Array) => void, signal?: AbortSignal): Promise<PassthroughStreamResult> {
    const ctx = await this.resolvePassthroughPipeline(agentApiKey, 'openai-responses', body, provenance);
    return this.passthroughStream(ctx, body as unknown as Record<string, unknown>, '/responses', body.model, signal, onChunk);
  }

  /** 流式直通（openai-responses，Rock 中转）。 */
  async streamForBotResponses(employeeId: string, agentBotId: string, body: ResponsesRequest, provenance: ConnectorProvenance | undefined, onChunk: (chunk: Uint8Array) => void, signal?: AbortSignal): Promise<PassthroughStreamResult> {
    const ctx = await this.resolvePassthroughPipelineByBotId(employeeId, agentBotId, 'openai-responses', body, provenance);
    return this.passthroughStream(ctx, body as unknown as Record<string, unknown>, '/responses', body.model, signal, onChunk);
  }

  /** 流式直通（anthropic-messages，Rock 中转）。 */
  async streamForBotAnthropic(employeeId: string, agentBotId: string, body: AnthropicRequest, provenance: ConnectorProvenance | undefined, onChunk: (chunk: Uint8Array) => void, signal?: AbortSignal): Promise<PassthroughStreamResult> {
    const ctx = await this.resolvePassthroughPipelineByBotId(employeeId, agentBotId, 'anthropic-messages', body, provenance);
    return this.passthroughStream(ctx, body as unknown as Record<string, unknown>, '/messages', body.model, signal, onChunk);
  }

  // ---- 直通转发 + usage/session 落库（REQ-0128）----

  private async passthroughComplete(
    ctx: PassthroughPipeline,
    body: Record<string, unknown>,
    pathSuffix: string,
    requestModel?: string,
  ): Promise<PassthroughCompleteResult> {
    const startedAt = Date.now();
    const turn = await this.beginPassthroughTurn(ctx, ctx.protocol, body);
    const result = await this.proxyService.passthrough(ctx.provider, ctx.protocol, body);
    if (!result.ok) {
      return { ok: false, status: result.status, rawBody: await result.text().catch(() => '') };
    }
    const rawBody = await result.text();
    await this.recordPassthroughResult(ctx, ctx.protocol, turn, startedAt, rawBody, pathSuffix, requestModel);
    return { ok: true, status: result.status, rawBody };
  }

  private async passthroughStream(
    ctx: PassthroughPipeline,
    body: Record<string, unknown>,
    pathSuffix: string,
    requestModel: string | undefined,
    signal: AbortSignal | undefined,
    onChunk: ((chunk: Uint8Array) => void) | undefined,
  ): Promise<PassthroughStreamResult> {
    const startedAt = Date.now();
    const turn = await this.beginPassthroughTurn(ctx, ctx.protocol, body);
    const result = await this.proxyService.passthrough(ctx.provider, ctx.protocol, body, signal);
    if (!result.ok) {
      return { ok: false, status: result.status, rawErrorText: await result.text().catch(() => '') };
    }
    let buffered = '';
    if (result.body) {
      for await (const chunk of result.body) {
        const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8');
        buffered += text;
        onChunk?.(chunk as Uint8Array);
      }
    }
    await this.recordPassthroughResult(ctx, ctx.protocol, turn, startedAt, buffered, pathSuffix, requestModel);
    return { ok: true, status: result.status, rawErrorText: '' };
  }

  // ---- 直通流水线：鉴权 → 额度 → 路由（跳过 chat 格式的记忆注入/翻译）----

  private async resolvePassthroughPipeline(
    agentApiKey: string,
    protocol: WireProtocol,
    body: { model?: string; [key: string]: unknown },
    provenance?: ConnectorProvenance,
  ): Promise<PassthroughPipeline> {
    const auth = await this.agentApiKeyService.resolveAgentByKey(agentApiKey);
    if (!auth) {
      throw new UnauthorizedException('Invalid Agent API Key');
    }
    const agent = await this.findAgent(auth.agentId);
    if (!agent || agent.isActive === false) {
      throw new UnauthorizedException('Agent not found or inactive');
    }
    return this.buildPassthroughPipeline(agent, auth.agentId, protocol, body, provenance);
  }

  private async resolvePassthroughPipelineByBotId(
    employeeId: string,
    agentBotId: string,
    protocol: WireProtocol,
    body: { model?: string; [key: string]: unknown },
    provenance?: ConnectorProvenance,
  ): Promise<PassthroughPipeline> {
    const { agent, agentId } = await this.resolveOwnedAgent(employeeId, agentBotId);
    return this.buildPassthroughPipeline(agent, agentId, protocol, body, provenance);
  }

  private async buildPassthroughPipeline(
    agent: AgentDocument,
    agentId: string,
    protocol: WireProtocol,
    body: { model?: string; [key: string]: unknown },
    provenance?: ConnectorProvenance,
  ): Promise<PassthroughPipeline> {
    const role = await this.agentRoleModel.findOne({ id: agent.roleId }).lean().exec();
    const roleCode = String(role?.code || '').trim();
    const tier = resolveRoleTier(roleCode);

    const provider = await this.resolveProvider(agent);
    const quotaExceeded = await this.checkQuota(agentId, agent);
    const { model, modelKey, routingReason } = await this.routeModel(agent, tier, body.model);

    // 三种 wire 协议都是顶层 model 字段：把路由后的上游模型名写回原始请求体。
    body.model = model.model;
    this.applyReasoningEffort(protocol, body);

    return {
      agent,
      agentId,
      provider,
      model,
      modelKey,
      routingReason,
      quotaExceeded,
      protocol,
      ...provenance === undefined ? {} : { provenance },
    };
  }

  /** 把 Rock 透传的 seagull 扩展字段 `reasoning_effort` 转成各协议的上游 reasoning 字段，并删除扩展字段避免泄漏。DSH 档位 `off` 归一为云端词汇 `none`。 */
  private applyReasoningEffort(protocol: WireProtocol, body: Record<string, unknown>): void {
    const raw = body.reasoning_effort;
    delete body.reasoning_effort;
    if (typeof raw !== 'string' || raw.length === 0) return;
    const effort = raw === 'off' ? 'none' : raw;
    if (protocol === 'chat-completions') {
      body.reasoning = { enabled: true, effort, verbosity: 'medium' };
    } else if (protocol === 'openai-responses') {
      body.reasoning = { effort };
    }
    // anthropic-messages 原生走 thinking.budget_tokens（数值），effort 无法无损映射，v1 不注入。
  }

  /** 直通路径的会话确保（REQ-0111/0128）。REQ-0228：`relaySource==='llm-relay'` 时重建 user 轨迹并返回本轮 turn；其余路径消息由 connector-event 重建，不在此落。 */
  private async beginPassthroughTurn(
    ctx: PassthroughPipeline,
    protocol: WireProtocol,
    body: Record<string, unknown>,
  ): Promise<PassthroughTurnContext> {
    const sessionId = this.resolvePassthroughSessionId(body, ctx.provenance);
    const userContent = passthroughUserContent(protocol, body);
    await this.ensureProxySession(sessionId, ctx.agentId, this.deriveSessionTitle(userContent));
    if (ctx.provenance?.relaySource !== 'llm-relay') {
      return { sessionId };
    }
    const turn = await this.rebuildRelayTurn(ctx, sessionId, protocol, body);
    return { sessionId, turn };
  }

  private resolvePassthroughSessionId(body: Record<string, unknown>, provenance?: ConnectorProvenance): string {
    // 会话归并主键优先级：x-rock-session-id（Rock/父会话）→ x-session-id（工具会话）→ body.sessionId → 兜底随机。
    const rockSessionId = String(provenance?.rockSessionId ?? '').trim();
    if (rockSessionId) return rockSessionId;
    const toolSessionId = String(provenance?.toolSessionId ?? '').trim();
    if (toolSessionId) return toolSessionId;
    const requested = String(body.sessionId ?? '').trim();
    return requested || `bot-${randomUUID()}`;
  }

  /** 直通路径的 usage/cost 回收（REQ-0128）：回 llm_logs + 会话级聚合；REQ-0228：`relaySource==='llm-relay'` 时补落 assistant 轨迹。 */
  private async recordPassthroughResult(
    ctx: PassthroughPipeline,
    protocol: WireProtocol,
    turn: PassthroughTurnContext,
    startedAt: number,
    rawText: string,
    pathSuffix: string,
    requestModel?: string,
  ): Promise<void> {
    const usage = usageFromRawText(protocol, rawText);
    const cost = await this.computePassthroughCost(ctx.model, usage);
    const tokens = usage ? recordedTokensOf(usage) : undefined;

    // 会话级 token/cost 聚合（不再经 assistant 消息落库）。
    await this.recordSessionUsage(turn.sessionId, tokens, cost);

    // relay 路径：无 connector-event 上报，从直通响应补落 assistant 轨迹。
    if (ctx.provenance?.relaySource === 'llm-relay' && turn.turn !== undefined) {
      await this.recordRelayAssistant(ctx, turn, rawText, protocol, tokens, cost, startedAt, Date.now());
    }

    this.logger.log(
      `[llm.routed] agent=${ctx.agentId} requested=${ctx.modelKey} routed=${ctx.model.model} reason=${ctx.routingReason}`,
    );

    await this.llmLogService.record({
      startedAt: new Date(startedAt).toISOString(),
      durationMs: Date.now() - startedAt,
      agentId: ctx.agentId,
      agentBotId: ctx.provenance?.agentBotId ?? ctx.agentId,
      botName: ctx.agent.name,
      employeeId: ctx.provenance?.employeeId,
      connectorClientId: ctx.provenance?.connectorClientId,
      relayed: ctx.provenance?.relayed ?? false,
      wireProtocol: protocol,
      pathSuffix,
      rockSessionId: ctx.provenance?.rockSessionId,
      toolSessionId: ctx.provenance?.toolSessionId,
      requestModel,
      mappedModel: ctx.provenance?.relayed ? RELAY_PLACEHOLDER_MODEL : ctx.modelKey,
      boundModel: ctx.modelKey,
      status: 200,
      success: true,
      tokens,
      cost,
      routingReason: ctx.routingReason,
      memoryDegraded: false,
    });
  }

  /** 会话级 token/cost 增量聚合（REQ-0225：llm-proxy 不再写 assistant 消息，cost 经此维护供会话视图展示）。 */
  private async recordSessionUsage(
    sessionId: string,
    tokens?: {
      input: number;
      output: number;
      total: number;
      cacheRead?: number;
      cacheWrite?: number;
      reasoning?: number;
    },
    cost?: number,
  ): Promise<void> {
    const inc: Record<string, number> = {};
    if (typeof cost === 'number' && Number.isFinite(cost)) inc.totalCost = cost;
    if (tokens) {
      if (Number.isFinite(tokens.input)) inc['totalTokens.input'] = tokens.input;
      if (Number.isFinite(tokens.output)) inc['totalTokens.output'] = tokens.output;
      if (Number.isFinite(tokens.total)) inc['totalTokens.total'] = tokens.total;
      if (Number.isFinite(tokens.reasoning)) inc['totalTokens.reasoning'] = tokens.reasoning;
      if (typeof tokens.cacheRead === 'number' && Number.isFinite(tokens.cacheRead)) inc['totalTokens.cacheRead'] = tokens.cacheRead;
      if (typeof tokens.cacheWrite === 'number' && Number.isFinite(tokens.cacheWrite)) inc['totalTokens.cacheWrite'] = tokens.cacheWrite;
    }
    if (Object.keys(inc).length === 0) return;
    await this.agentSessionModel
      .updateOne({ id: sessionId }, { $inc: inc, $set: { lastActiveAt: new Date() } })
      .exec();
  }

  /**
   * relay 路径（`relaySource==='llm-relay'`）的 user 轨迹重建（REQ-0228 / REQ-0229）。
   * 压缩安全：不重放历史，仅当「末位真实 user 内容」相对上一条已写 user 变化时才落新 user 并自增 turn；
   * 会话压缩只删历史、不删「当前轮新 user 输入」，故不依赖消息数水位。
   * REQ-0229：末位扫描跳过 runtime-context 快照与 tool_result；tool_result 挂到上一轮 assistant 消息，不当作新 user、不自增 turn。
   */
  private async rebuildRelayTurn(
    ctx: PassthroughPipeline,
    sessionId: string,
    protocol: WireProtocol,
    body: Record<string, unknown>,
  ): Promise<number> {
    const newUser = relayNewUserContent(protocol, body);
    const toolResults = relayToolResults(protocol, body);
    const session = await this.agentSessionModel.findOne({ id: sessionId }, { metadata: 1 }).lean().exec();
    const meta = (session?.metadata ?? {}) as Record<string, unknown>;
    const currentTurn = toNum(meta.relayTurn);

    // 工具结果：挂到对应 assistant 消息的 tool_call part，不当作新 user、不自增 turn。
    if (toolResults.length > 0) {
      await this.recordRelayToolResults(sessionId, currentTurn, toolResults);
    }

    if (!newUser || String(meta.relayLastUser ?? '') === newUser) {
      return currentTurn > 0 ? currentTurn : 1;
    }

    const updated = await this.agentSessionModel
      .findOneAndUpdate(
        { id: sessionId },
        { $inc: { 'metadata.relayTurn': 1 }, $set: { 'metadata.relayLastUser': newUser, 'metadata.relayStep': 0, lastActiveAt: new Date() } },
        { new: true },
      )
      .lean()
      .exec();
    const turn = toNum((updated?.metadata as Record<string, unknown> | undefined)?.relayTurn);

    const messageId = randomUUID();
    await this.agentMessageModel.create({
      id: messageId,
      runId: `relay-${sessionId}`,
      agentId: ctx.agentId,
      sessionId,
      role: 'user',
      sequence: turn * 1_000_000 + 1,
      content: newUser,
      status: 'completed',
      turn,
      stepIndex: 0,
      metadata: { source: 'llm-proxy', type: 'user.message', relayed: true },
      timestamp: new Date(),
    } as unknown as AgentMessage);
    await this.appendMessageId(sessionId, messageId);
    return turn;
  }

  /** relay 路径（`relaySource==='llm-relay'`）的 assistant 轨迹重建：正文 + 工具调用 parts（step 号递增、part 计时）。 */
  private async recordRelayAssistant(
    ctx: PassthroughPipeline,
    turn: PassthroughTurnContext,
    rawText: string,
    protocol: WireProtocol,
    tokens: { input: number; output: number; total: number; cacheRead?: number; cacheWrite?: number; reasoning?: number } | undefined,
    cost: number | undefined,
    startedAt: number,
    endedAt: number,
  ): Promise<void> {
    const { text, toolCalls, reasoning } = relayAssistantFromRawText(protocol, rawText);
    if (!text.trim() && toolCalls.length === 0 && !reasoning.trim()) return;

    const turnNo = turn.turn ?? 0;
    const stepIndex = await this.nextRelayStep(turn.sessionId);
    const messageId = randomUUID();
    await this.agentMessageModel.create({
      id: messageId,
      runId: `relay-${turn.sessionId}`,
      agentId: ctx.agentId,
      sessionId: turn.sessionId,
      role: 'assistant',
      sequence: turnNo * 1_000_000 + 2,
      content: buildRelayAssistantContent(text),
      status: 'completed',
      turn: turnNo,
      stepIndex,
      tokens,
      ...(typeof cost === 'number' && Number.isFinite(cost) ? { cost } : {}),
      finish: toolCalls.length > 0 ? 'tool-calls' : 'stop',
      metadata: {
        source: 'llm-proxy',
        type: 'assistant.message',
        relayed: true,
        ...(toolCalls.length > 0 ? { toolCalls } : {}),
      },
      timestamp: new Date(),
    } as unknown as AgentMessage);
    await this.appendMessageId(turn.sessionId, messageId);

    // 模型思考（reasoning/thinking）：落 reasoning part，供前端轨迹视图展示（REQ-0229）；带计时（REQ-0232）。
    if (reasoning.trim()) {
      await this.agentPartModel.create({
        id: randomUUID(),
        runId: `relay-${turn.sessionId}`,
        messageId,
        sequence: -1,
        type: 'reasoning',
        status: 'completed',
        content: reasoning.trim(),
        turn: turnNo,
        startedAt: new Date(startedAt),
        endedAt: new Date(endedAt),
        metadata: { source: 'llm-proxy', type: 'assistant.reasoning' },
        timestamp: new Date(),
      } as unknown as AgentPart);
    }

    for (const [index, call] of toolCalls.entries()) {
      await this.agentPartModel.create({
        id: randomUUID(),
        runId: `relay-${turn.sessionId}`,
        messageId,
        sequence: index,
        type: 'tool_call',
        status: 'completed',
        toolId: call.name,
        ...(call.id ? { toolCallId: call.id } : {}),
        input: parseRelayArguments(call.arguments),
        turn: turnNo,
        startedAt: new Date(startedAt),
        endedAt: new Date(endedAt),
        metadata: { source: 'llm-proxy', type: 'assistant.message' },
        timestamp: new Date(),
      } as unknown as AgentPart);
    }
  }

  /** relay 路径 step 计数：session 上原子自增 `metadata.relayStep`，返回本轮第几步（1-based，换轮时由 `rebuildRelayTurn` 重置）。 */
  private async nextRelayStep(sessionId: string): Promise<number> {
    const updated = await this.agentSessionModel
      .findOneAndUpdate(
        { id: sessionId },
        { $inc: { 'metadata.relayStep': 1 } },
        { new: true },
      )
      .lean()
      .exec();
    const step = toNum((updated?.metadata as Record<string, unknown> | undefined)?.relayStep);
    return step > 0 ? step : 1;
  }

  /** relay 路径（`relaySource==='llm-relay'`）的工具结果重建（REQ-0229）：挂到对应 assistant 消息的 tool_call part。 */
  private async recordRelayToolResults(
    sessionId: string,
    turn: number,
    toolResults: RelayToolResult[],
  ): Promise<void> {
    const runId = `relay-${sessionId}`;
    for (const result of toolResults) {
      if (!result.toolUseId) continue;
      // 请求体带全量历史，已落过的 tool_result 幂等跳过。
      const existing = await this.agentPartModel
        .findOne({ runId, toolCallId: result.toolUseId, type: 'tool_result' })
        .lean()
        .exec();
      if (existing) continue;
      const callPart = await this.agentPartModel
        .findOne({ runId, toolCallId: result.toolUseId, type: 'tool_call' })
        .lean()
        .exec();
      const messageId = String(callPart?.messageId ?? '');
      if (!messageId) continue;
      await this.agentPartModel.create({
        id: randomUUID(),
        runId,
        messageId,
        sequence: toNum(callPart?.sequence) + 1,
        type: 'tool_result',
        status: result.isError ? 'error' : 'completed',
        ...(typeof callPart?.toolId === 'string' ? { toolId: callPart.toolId } : {}),
        toolCallId: result.toolUseId,
        ...(result.isError ? { error: result.content } : { content: result.content }),
        ...(typeof callPart?.turn === 'number' ? { turn: callPart.turn } : { turn }),
        // 往返计时：从对应 tool_call 结束到本次工具结果到达（REQ-0232）；旧 tool_call 无 endedAt 时回退当前时间。
        startedAt: callPart?.endedAt ?? new Date(),
        endedAt: new Date(),
        metadata: { source: 'llm-proxy', type: 'tool.result', relayed: true },
        timestamp: new Date(),
      } as unknown as AgentPart);
    }
  }

  private async computePassthroughCost(model: ModelRegistryDocument, usage?: ProxyChatUsage): Promise<number | undefined> {
    if (!usage) return undefined;
    const providerName = model.provider || model.category || '';
    const pricing = await this.modelPricingService.getPricing(providerName, model.model);
    if (!pricing) return undefined;
    return this.modelPricingService.calculateCost(pricing, {
      input: usage.promptTokens,
      output: usage.completionTokens,
    });
  }

  // ════════════════════════════════════════════════════════════════════
  // [停用·翻译入口逻辑] 以下 streamResponsesWith / streamAnthropicWith / streamWith
  // 及 resolvePipeline / resolvePipelineByBotId 是旧「Responses/Anthropic ↔ 内部 chat」
  // 翻译链路的入口，已由全协议直通（passthrough）替代，当前不可达，保留待恢复。
  // 恢复方式见 docs/requirement/REQ-0127_LLM_PROXY_PROTOCOL_PASSTHROUGH.md §5 备注。
  // ════════════════════════════════════════════════════════════════════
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
    const { agent, agentId } = await this.resolveOwnedAgent(employeeId, agentBotId);
    return this.buildPipeline(agent, agentId, body, provenance);
  }

  /** Rock 专属助理按 slug 取 skill 全文（REQ-0109）：校验 bot ownership + slug ∈ agent 绑定池。 */
  async getSkillForBot(
    employeeId: string,
    agentBotId: string,
    slug: string,
  ): Promise<{ id: string; name: string; slug: string; content: string }> {
    const { agent } = await this.resolveOwnedAgent(employeeId, agentBotId);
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

  /** Rock 部署清单（REQ-0207/REQ-0208/REQ-0210）：该 bot 绑定且 deployToExecutor=true 的 skill
   *  + 每 bot 身份模板（perBotIdentity=true）渲染成的 `bot-{no}`，返回可直接写入执行器的完整 markdown。 */
  async listDeploySkillsForBot(employeeId: string, agentBotId: string): Promise<DeploySkillPayload[]> {
    const { agent } = await this.resolveOwnedAgent(employeeId, agentBotId);
    const boundSkillIds = Array.from(
      new Set((agent.skills || []).map((id) => String(id || '').trim()).filter(Boolean)),
    );

    const boundSkills = boundSkillIds.length
      ? await this.skillModel
          .find({ id: { $in: boundSkillIds }, deployToExecutor: true, status: { $ne: 'disabled' } })
          .lean()
          .exec()
      : [];
    const identityTemplates = await this.skillModel
      .find({ perBotIdentity: true, status: { $ne: 'disabled' } })
      .lean()
      .exec();

    const skillById = new Map((boundSkills || []).map((item: any) => [String(item.id || ''), item]));
    const deploySkills: DeploySkillPayload[] = [];
    for (const skillId of boundSkillIds) {
      const skill = skillById.get(skillId);
      if (!skill) continue;
      deploySkills.push({
        slug: String(skill.slug || ''),
        name: String(skill.name || ''),
        description: String(skill.description || ''),
        ...(skill.contentHash ? { contentHash: String(skill.contentHash) } : {}),
        markdown: this.buildDeploySkillMarkdown(skill),
      });
    }

    // 每 bot 身份 skill：占位符替换 + slug/目录 = bot-{no}。
    const no = String(agent.no || '').trim();
    if (no && identityTemplates.length) {
      const role = agent.roleId
        ? await this.agentRoleModel.findOne({ id: agent.roleId }).select({ code: 1 }).lean().exec()
        : null;
      const roleCode = String(role?.code || '').trim();
      const skillIds = Array.from(new Set((agent.skills || []).map((id) => String(id || '').trim()).filter(Boolean)));
      const skillDocs = skillIds.length
        ? await this.skillModel.find({ id: { $in: skillIds } }).select({ name: 1, slug: 1 }).lean().exec()
        : [];
      const skillNames = (skillDocs || []).map((s: any) => String(s.name || s.slug || '').trim()).filter(Boolean);
      const slug = botIdentitySlug(no);
      const projectSlug = await this.resolveProjectSlug(agent.projectId);
      const identityData = {
        no,
        name: String(agent.name || ''),
        roleCode,
        projectId: String(agent.projectId || ''),
        projectSlug,
        tools: agent.tools || [],
        skills: skillNames,
      };
      for (const template of identityTemplates as any[]) {
        const markdown = buildBotIdentitySkillMarkdown(template, identityData);
        deploySkills.push({
          slug,
          name: slug,
          description: `${botIdentityDisplayName(no)}（${agent.name}）身份与工作入口`,
          contentHash: botIdentityContentHash(markdown),
          markdown,
        });
      }
    }

    return deploySkills;
  }

  /** 解析 bot 所属项目的 slug（供身份 skill 对外渲染，避免暴露内部项目 id）。 */
  private async resolveProjectSlug(projectId?: string): Promise<string> {
    const id = String(projectId || '').trim();
    if (!id) return '';
    const project = await this.agentModel.db
      .collection('projects')
      .findOne({ id }, { projection: { slug: 1 } });
    return String((project as { slug?: string } | null)?.slug || '').trim();
  }

  /** 部署用 markdown：优先 metadata.rawMd（完整原文），否则用 frontmatter + 正文拼装。 */
  private buildDeploySkillMarkdown(skill: Record<string, any>): string {
    const rawMd = typeof skill?.metadata?.rawMd === 'string' ? skill.metadata.rawMd.trim() : '';
    if (rawMd) return rawMd.endsWith('\n') ? rawMd : `${rawMd}\n`;

    const name = String(skill.name || skill.slug || '').trim();
    const description = String(skill.description || '').trim();
    const lines = ['---', `name: ${name}`, `description: ${description}`];
    const category = String(skill.category || '').trim();
    if (category) lines.push(`category: ${category}`);
    const tags = Array.isArray(skill.tags)
      ? Array.from(new Set(skill.tags.map((tag: any) => String(tag || '').trim()).filter(Boolean)))
      : [];
    if (tags.length) lines.push(`tags: ${tags.join(', ')}`);
    lines.push('---', '');

    const content = String(skill.content || '').trim();
    return `${lines.join('\n')}\n${content ? `${content}\n` : ''}`;
  }

  // [停用·翻译入口逻辑] buildPipeline（旧 8 步流水线，含 chat 格式记忆注入）已由
  // buildPassthroughPipeline 替代，当前不可达，保留待恢复（见 REQ-0127 备注）。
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
      const provider = await this.providerModel.findOne({ id: providerId }).exec();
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

  // [停用·翻译入口逻辑] 以下 injectContext / renderSkillBlock / renderIdentityBlock /
  // renderMemoryBlock / recordUsage / beginProxyTurn / resolveSessionId /
  // extractLastUserContent / computeCost / emitRoutedMetric / logInjectLatency /
  // extractText / splitKeywords 是旧 chat 格式的记忆注入与 usage/session 落库，
  // 已由 beginPassthroughTurn / recordPassthroughResult 替代，当前不可达，保留待恢复。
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
        rockSessionId: ctx.provenance?.rockSessionId,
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
    // 优先用 Rock 中转透传的 DSH 会话 id（`x-rock-session-id`），其次工具会话 id（`x-session-id`），
    // 保证任务级调用归并到同一会话。
    const rockSessionId = String(provenance?.rockSessionId ?? '').trim();
    if (rockSessionId) return rockSessionId;
    const toolSessionId = String(provenance?.toolSessionId ?? '').trim();
    if (toolSessionId) return toolSessionId;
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
    const lookup = isValidObjectId(normalized)
      ? { $or: [{ _id: normalized }, { id: normalized }] }
      : { id: normalized };
    return this.agentModel.findOne(lookup).exec();
  }

  /**
   * 解析并校验「员工拥有的 bot」：接受内部 id 或对外工号 no（REQ-0211/0214），
   * 先解析到规范 id 再查 agent 并做 ownership 校验。
   */
  private async resolveOwnedAgent(
    employeeId: string,
    agentBotId: string,
  ): Promise<{ agent: AgentDocument; agentId: string }> {
    const agentId = await this.seatClaimService.resolveAgentIdByIdentifier(agentBotId);
    const ownedBotIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!agentId || !ownedBotIds.includes(agentId)) {
      throw new ForbiddenException(`Employee '${employeeId}' does not own bot '${agentBotId}'`);
    }
    const agent = await this.findAgent(agentId);
    if (!agent || agent.isActive === false) {
      throw new UnauthorizedException('Agent not found or inactive');
    }
    return { agent, agentId };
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
  reasoning?: number;
} {
  const cacheRead = usage.cachedTokens ?? 0;
  const cacheWrite = usage.cacheWriteTokens ?? 0;
  const reasoning = usage.reasoningTokens ?? 0;
  return {
    input: Math.max(0, usage.promptTokens - cacheRead - cacheWrite),
    output: usage.completionTokens,
    total: usage.totalTokens,
    ...(cacheRead > 0 ? { cacheRead } : {}),
    ...(cacheWrite > 0 ? { cacheWrite } : {}),
    ...(reasoning > 0 ? { reasoning } : {}),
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
        // `output` 可能是 content parts（`[{ type: 'input_text', ... }]`），必须与 message 一样拍平，
        // 否则 `input_text` 会原样漏进上游 Chat Completions 请求，被 DeepSeek 以 422 拒绝。
        messages.push({ role: 'tool', tool_call_id: output.call_id, content: flattenResponsesContent(output.output) });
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

// ===== 直通 usage 回收（REQ-0128）：从原始响应文本提取归一化 usage 与助手文本 =====

function toNum(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** 扫描原始响应文本：非流式整体 JSON，或流式逐 `data:` 行的 JSON 对象。 */
function scanJsonObjects(raw: string): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try { out.push(JSON.parse(trimmed) as Record<string, unknown>); } catch { /* ignore */ }
    return out;
  }
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith('data:')) continue;
    const data = t.slice(5).trim();
    if (!data || data === '[DONE]') continue;
    try { out.push(JSON.parse(data) as Record<string, unknown>); } catch { /* ignore */ }
  }
  return out;
}

/** 按协议从原始响应文本提取归一化 usage（REQ-0128）。 */
function usageFromRawText(protocol: WireProtocol, raw: string): ProxyChatUsage | undefined {
  const objs = scanJsonObjects(raw);
  const usages = objs
    .map((o) => (o.usage as Record<string, unknown> | undefined)
      ?? ((o.response as Record<string, unknown> | undefined)?.usage as Record<string, unknown> | undefined)
      ?? ((o.message as Record<string, unknown> | undefined)?.usage as Record<string, unknown> | undefined))
    .filter((u): u is Record<string, unknown> => Boolean(u));
  if (!usages.length) return undefined;

  if (protocol === 'openai-responses') {
    const usage = usages[0];
    const prompt = toNum(usage.input_tokens);
    const completion = toNum(usage.output_tokens);
    const cached = usage.input_tokens_details
      ? toNum((usage.input_tokens_details as Record<string, unknown>).cached_tokens)
      : undefined;
    const reasoningTokens = usage.output_tokens_details
      ? toNum((usage.output_tokens_details as Record<string, unknown>).reasoning_tokens)
      : undefined;
    return {
      promptTokens: prompt,
      completionTokens: completion,
      totalTokens: toNum(usage.total_tokens) || prompt + completion,
      ...(cached === undefined ? {} : { cachedTokens: cached }),
      ...(reasoningTokens === undefined ? {} : { reasoningTokens }),
    };
  }

  if (protocol === 'anthropic-messages') {
    // Anthropic 流式把 usage 拆成两段：message_start 带 input/cache（output_tokens 恒为 0），
    // 真实的 output 在最后一条 message_delta。合并口径：input/cache 取首条、output 取末条非 0。
    const first = usages[0];
    const completion = lastNonZero(usages, 'output_tokens');
    const cacheRead = toNum(first.cache_read_input_tokens);
    const cacheWrite = toNum(first.cache_creation_input_tokens);
    const prompt = toNum(first.input_tokens) + cacheRead + cacheWrite;
    return {
      promptTokens: prompt,
      completionTokens: completion,
      totalTokens: prompt + completion,
      ...(cacheRead > 0 ? { cachedTokens: cacheRead } : {}),
      ...(cacheWrite > 0 ? { cacheWriteTokens: cacheWrite } : {}),
    };
  }

  // chat-completions
  const usage = usages[0];
  const prompt = toNum(usage.prompt_tokens);
  const completion = toNum(usage.completion_tokens);
  const cached = usage.prompt_tokens_details
    ? toNum((usage.prompt_tokens_details as Record<string, unknown>).cached_tokens)
    : undefined;
  const reasoningTokens = usage.completion_tokens_details
    ? toNum((usage.completion_tokens_details as Record<string, unknown>).reasoning_tokens)
    : undefined;
  return {
    promptTokens: prompt,
    completionTokens: completion,
    totalTokens: toNum(usage.total_tokens) || prompt + completion,
    ...(cached === undefined ? {} : { cachedTokens: cached }),
    ...(reasoningTokens === undefined ? {} : { reasoningTokens }),
  };
}

/** 从多条 usage 中取最后一个非 0 的字段值（Anthropic 流式：output 在 message_delta 才到位）。 */
function lastNonZero(usages: Array<Record<string, unknown>>, key: string): number {
  for (let i = usages.length - 1; i >= 0; i -= 1) {
    const value = toNum(usages[i][key]);
    if (value > 0) return value;
  }
  return 0;
}

/** 按协议从原始请求体提取第一条 user 文本（真实任务；末位的 runtime-context 快照 `<system-reminder>` 不参与 title）。 */
function passthroughUserContent(protocol: WireProtocol, body: Record<string, unknown>): string {
  const contentOf = (c: unknown): string => {
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) {
      return c
        .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
        .filter(Boolean)
        .join('\n');
    }
    return '';
  };

  if (protocol === 'openai-responses') {
    const input = (body.input as unknown[] | undefined) ?? [];
    for (const item of input) {
      const record = item as Record<string, unknown>;
      if (record?.type === 'message' && record.role === 'user') {
        return contentOf(record.content);
      }
    }
    return '';
  }

  const messages = (body.messages as unknown[] | undefined) ?? [];
  for (const m of messages) {
    const message = m as Record<string, unknown>;
    if (message?.role === 'user') {
      return contentOf(message.content);
    }
  }
  return '';
}

// ===== relay 轨迹重建 helper（REQ-0228）=====

/** relay 响应解析出的工具调用。 */
interface RelayToolCall {
  id: string;
  name: string;
  arguments: string;
}

/** 从 content 值（string 或 content block 数组）提取可见文本。 */
function relayContentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (!part || typeof part !== 'object') return '';
        const p = part as Record<string, unknown>;
        if (typeof p.text === 'string') return p.text;
        if (typeof p.content === 'string') return p.content;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

/** 提取 reasoning output item 的人类可读思考内容：优先 `summary`（摘要），回退 `content`（原始 CoT）。 */
function relayReasoningText(item: Record<string, unknown>): string {
  const summary = relayContentText(item.summary);
  if (summary) return summary;
  return relayContentText(item.content);
}

/** relay 请求体解析出的工具结果（anthropic `tool_result` 块 / responses `function_call_output`）。 */
interface RelayToolResult {
  toolUseId: string;
  content: string;
  isError: boolean;
}

/** DSH/OpenCode 注入的 runtime-context 快照前缀（这些不是真实用户输入）。 */
const RUNTIME_CONTEXT_PREFIXES = ['<system-reminder', '<skill_content', '<available_skills', 'Time sampled while preparing', 'Instructions from:'] as const;

/** 判断文本块是否为 DSH 注入的 runtime-context 快照（system-reminder / skill_content / Time sampled 头）。 */
function isRuntimeContextSnapshot(text: string): boolean {
  const head = text.trimStart();
  return RUNTIME_CONTEXT_PREFIXES.some((prefix) => head.startsWith(prefix));
}

/** 从 user 消息 content 提取「真实用户文本」：跳过 tool_result 块、synthetic 合成块与 runtime-context 快照。 */
function relayRealUserText(content: unknown): string {
  if (typeof content === 'string') return isRuntimeContextSnapshot(content) ? '' : content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (!part || typeof part !== 'object') return '';
        const p = part as Record<string, unknown>;
        if (p.type === 'tool_result') return '';
        // OpenCode 会在 user content 里注入「工具执行说明 / 继续提示」等 synthetic 合成块（synthetic: true），
        // 以及部分执行器用 type:'synthetic' 表示合成消息；这些不是真实用户输入，不应触发新轮。
        if (p.synthetic === true || p.type === 'synthetic') return '';
        if (typeof p.text === 'string') return isRuntimeContextSnapshot(p.text) ? '' : p.text;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

/** 工具结果正文提取：string 或 block 数组。 */
function relayResultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (!part || typeof part !== 'object') return '';
        const p = part as Record<string, unknown>;
        if (typeof p.text === 'string') return p.text;
        if (typeof p.content === 'string') return p.content;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return content === undefined || content === null ? '' : String(content);
}

/** 从请求体提取本轮携带的工具结果（anthropic 的 user `tool_result` 块 / responses 的 `function_call_output`）。 */
function relayToolResults(protocol: WireProtocol, body: Record<string, unknown>): RelayToolResult[] {
  const results: RelayToolResult[] = [];
  if (protocol === 'openai-responses') {
    const input = (body.input as unknown[] | undefined) ?? [];
    for (const item of input) {
      const record = item as Record<string, unknown>;
      if (record?.type === 'function_call_output') {
        results.push({
          toolUseId: typeof record.call_id === 'string' ? record.call_id : '',
          content: relayResultText(record.output),
          isError: false,
        });
      }
    }
    return results;
  }
  const messages = (body.messages as unknown[] | undefined) ?? [];
  for (const message of messages) {
    const m = message as Record<string, unknown>;
    if (m?.role !== 'user') continue;
    if (!Array.isArray(m.content)) continue;
    for (const part of m.content) {
      const p = part as Record<string, unknown>;
      if (p?.type !== 'tool_result') continue;
      results.push({
        toolUseId: typeof p.tool_use_id === 'string' ? p.tool_use_id : '',
        content: relayResultText(p.content),
        isError: p.is_error === true,
      });
    }
  }
  return results;
}

/** 按协议从原始请求体提取「末位真实 user」文本（本轮新增输入；跳过 runtime-context 快照与 tool_result）。 */
function relayNewUserContent(protocol: WireProtocol, body: Record<string, unknown>): string {
  if (protocol === 'openai-responses') {
    const input = (body.input as unknown[] | undefined) ?? [];
    for (let i = input.length - 1; i >= 0; i -= 1) {
      const record = input[i] as Record<string, unknown>;
      if (record?.type === 'message' && record.role === 'user') {
        const text = relayRealUserText(record.content);
        if (text) return text;
      }
    }
    return '';
  }
  const messages = (body.messages as unknown[] | undefined) ?? [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i] as Record<string, unknown>;
    if (message?.role === 'user') {
      const text = relayRealUserText(message.content);
      if (text) return text;
    }
  }
  return '';
}

/** relay 响应解析出的 assistant 正文 + 工具调用 + 思考（reasoning/thinking）。 */
interface RelayAssistant {
  text: string;
  toolCalls: RelayToolCall[];
  reasoning: string;
}

/** 按协议从原始响应文本提取 assistant 正文 + 工具调用 + 思考。 */
function relayAssistantFromRawText(protocol: WireProtocol, raw: string): RelayAssistant {
  const objs = scanJsonObjects(raw);
  switch (protocol) {
    case 'openai-responses': return relayResponsesAssistant(objs);
    case 'anthropic-messages': return relayAnthropicAssistant(objs);
    default: return relayChatAssistant(objs);
  }
}

/** chat-completions：非流式 `choices[].message` / 流式 `choices[].delta` 累积（正文 + `reasoning_content` + 工具调用）。 */
function relayChatAssistant(objs: Array<Record<string, unknown>>): RelayAssistant {
  let text = '';
  let reasoning = '';
  const toolCalls: RelayToolCall[] = [];
  for (const obj of objs) {
    const choice = (obj.choices as unknown[] | undefined)?.[0] as Record<string, unknown> | undefined;
    const message = (choice?.message ?? choice?.delta) as Record<string, unknown> | undefined;
    if (message === undefined) continue;
    if (typeof message.content === 'string') text += message.content;
    if (typeof message.reasoning_content === 'string') reasoning += message.reasoning_content;
    for (const raw of (message.tool_calls as unknown[] | undefined) ?? []) {
      const call = raw as Record<string, unknown>;
      const fn = call.function as Record<string, unknown> | undefined;
      const id = typeof call.id === 'string' ? call.id : '';
      const name = typeof fn?.name === 'string' ? fn.name : '';
      const args = typeof fn?.arguments === 'string' ? fn.arguments : '';
      const index = toNum(call.index);
      if (Number.isFinite(Number(call.index))) {
        mergeRelayToolCall(toolCalls, index, id, name, args);
      } else if (name || id) {
        toolCalls.push({ id, name, arguments: args });
      }
    }
  }
  return { text: text.trim(), toolCalls: compactRelayToolCalls(toolCalls), reasoning: reasoning.trim() };
}

/** openai-responses：非流式 `output` 数组 / 流式 `output_text.delta` + reasoning 摘要/正文 + `output_item.added` + `function_call_arguments.done`。 */
function relayResponsesAssistant(objs: Array<Record<string, unknown>>): RelayAssistant {
  let text = '';
  let reasoning = '';
  const toolCalls: RelayToolCall[] = [];
  for (const obj of objs) {
    // 非流式：完整 output 数组
    if (Array.isArray(obj.output)) {
      for (const raw of obj.output as unknown[]) {
        const item = raw as Record<string, unknown>;
        if (item.type === 'message') text += relayContentText(item.content);
        else if (item.type === 'reasoning') reasoning += relayReasoningText(item);
        else if (item.type === 'function_call') {
          toolCalls.push({
            id: typeof item.call_id === 'string' ? item.call_id : (typeof item.id === 'string' ? item.id : ''),
            name: typeof item.name === 'string' ? item.name : '',
            arguments: typeof item.arguments === 'string' ? item.arguments : '',
          });
        }
      }
      continue;
    }

    const type = typeof obj.type === 'string' ? obj.type : '';
    const item = obj.item as Record<string, unknown> | undefined;

    // 流式：正文 delta
    if (type === 'response.output_text.delta' && typeof obj.delta === 'string') text += obj.delta;

    // 流式：reasoning 摘要/正文 delta（`reasoning_summary_text.delta` / `reasoning_text.delta`）
    if (
      (type === 'response.reasoning_summary_text.delta' || type === 'response.reasoning_text.delta') &&
      typeof obj.delta === 'string'
    ) {
      reasoning += obj.delta;
    }

    // 流式：reasoning 摘要/正文 done（部分 provider 只给全文不给 delta）
    if (
      (type === 'response.reasoning_summary_text.done' || type === 'response.reasoning_text.done') &&
      typeof obj.text === 'string' &&
      obj.text
    ) {
      reasoning = obj.text;
    }

    // 流式：reasoning output item（added/done）——done 携带完整 summary/content，作为权威覆盖增量
    if ((type === 'response.output_item.added' || type === 'response.output_item.done') && item?.type === 'reasoning') {
      const full = relayReasoningText(item);
      if (full) reasoning = full;
    }

    // 流式：function_call
    if (type === 'response.output_item.added' && item?.type === 'function_call') {
      const index = toNum(obj.output_index);
      const id = typeof item.call_id === 'string' ? item.call_id : (typeof item.id === 'string' ? item.id : '');
      mergeRelayToolCall(toolCalls, index, id, typeof item.name === 'string' ? item.name : '', '');
    }
    if (type === 'response.function_call_arguments.done' && typeof obj.arguments === 'string') {
      mergeRelayToolCall(toolCalls, toNum(obj.output_index), '', '', obj.arguments);
    }
  }
  return { text: text.trim(), toolCalls: compactRelayToolCalls(toolCalls), reasoning: reasoning.trim() };
}

/** anthropic-messages：非流式 `content` 数组 / 流式 `content_block_start` + `content_block_delta`（正文 + thinking + 工具调用）。 */
function relayAnthropicAssistant(objs: Array<Record<string, unknown>>): RelayAssistant {
  let text = '';
  let reasoning = '';
  const toolCalls: RelayToolCall[] = [];
  for (const obj of objs) {
    if (Array.isArray(obj.content)) {
      for (const raw of obj.content as unknown[]) {
        const block = raw as Record<string, unknown>;
        if (block.type === 'text' && typeof block.text === 'string') text += block.text;
        else if (block.type === 'thinking' && typeof block.thinking === 'string') reasoning += block.thinking;
        else if (block.type === 'tool_use') {
          const input = block.input;
          toolCalls.push({
            id: typeof block.id === 'string' ? block.id : '',
            name: typeof block.name === 'string' ? block.name : '',
            arguments: input === undefined ? '' : JSON.stringify(input),
          });
        }
      }
    }
    const delta = obj.delta as Record<string, unknown> | undefined;
    if (delta?.type === 'text_delta' && typeof delta.text === 'string') text += delta.text;
    if (delta?.type === 'thinking_delta' && typeof delta.thinking === 'string') reasoning += delta.thinking;
    const block = obj.content_block as Record<string, unknown> | undefined;
    if (obj.type === 'content_block_start' && block?.type === 'tool_use') {
      mergeRelayToolCall(toolCalls, toNum(obj.index), typeof block.id === 'string' ? block.id : '', typeof block.name === 'string' ? block.name : '', '');
    }
    if (delta?.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
      mergeRelayToolCall(toolCalls, toNum(obj.index), '', '', delta.partial_json);
    }
  }
  return { text: text.trim(), toolCalls: compactRelayToolCalls(toolCalls), reasoning: reasoning.trim() };
}

/** 流式工具调用按 index 合并；首帧带 id/name，后续帧累积 arguments 片段。 */
function mergeRelayToolCall(calls: RelayToolCall[], index: number, id: string, name: string, argsDelta: string): void {
  let call = calls[index];
  if (call === undefined) {
    call = { id, name, arguments: '' };
    calls[index] = call;
  }
  if (call.id === '' && id !== '') call.id = id;
  if (call.name === '' && name !== '') call.name = name;
  call.arguments += argsDelta;
}

/** 去掉稀疏数组的空洞（流式工具调用可能非连续 index）。 */
function compactRelayToolCalls(calls: RelayToolCall[]): RelayToolCall[] {
  return calls.filter((call): call is RelayToolCall => call !== undefined);
}

/** assistant 落库正文：只保留正文；无正文返回空串（工具调用已在 `tool_call` parts，不再回退 `[工具调用]` 占位，REQ-0232）。 */
function buildRelayAssistantContent(text: string): string {
  return text.trim();
}

/** 解析工具参数 JSON 字符串；非 JSON 回退原始值。 */
function parseRelayArguments(raw: unknown): unknown {
  if (typeof raw !== 'string' || raw.trim() === '') return raw;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}
