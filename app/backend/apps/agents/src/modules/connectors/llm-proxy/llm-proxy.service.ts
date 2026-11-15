import { Inject, Injectable, Logger, UnauthorizedException, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../../schemas/agent-role.schema';
import { Provider, ProviderDocument } from '../../../schemas/provider.schema';
import { ModelRegistry, ModelRegistryDocument } from '../../../schemas/model-registry.schema';
import { AgentMessage, AgentMessageDocument } from '../../../schemas/agent-message.schema';
import { Skill, SkillDocument } from '../../../schemas/agent-skill.schema';
import { AgentApiKeyService } from '../../agent-api-keys/agent-api-key.service';
import { MemoryRouterService } from '../../memory/memory-router.service';
import { MemoryScope, MemoryTier } from '../../memory/contracts/memory-provider.interface';
import { ProxyService } from '../../proxy';
import { ModelPricingService } from '../../models/model-pricing.service';
import { SeatClaimService } from '../seat-claim/seat-claim.service';
import { SKILL_CONTENT_MAX_INJECT_LENGTH } from '../../agents/agent.constants';
import {
  buildMessageCenterEvent,
  MESSAGE_BUS,
  MESSAGE_CENTER_EVENT_SOURCE_AGENTS,
  type MessageBus,
} from '@libs/infra';
import { resolveRoleTier } from '../contracts/role-tier.resolver';
import type { RoleTier } from '../../memory/memory-guardrail.service';
import type { ChatCompletionMessage, ChatCompletionRequest, ChatCompletionResponse, ChatCompletionChunk, ConnectorProvenance } from './llm-proxy.types';

/** tier → 档位（D-022 静态映射，M2 v1 无 scenario 调整） */
const TIER_LEVEL: Record<RoleTier, 'high' | 'medium' | 'low'> = {
  core_kernel: 'high',
  manager: 'high',
  executor: 'medium',
  intern: 'low',
};

/** 专属助理角色 code（D-035），其 LLM 调用常驻注入入职 skill。 */
const ASSISTANT_ROLE_CODE = 'human-exclusive-assistant';

/** 入职 skill 的稳定 slug，来自 `docs/skill/rock-onboarding-tool-install.md` 同步。 */
const ONBOARDING_SKILL_SLUG = 'rock-onboarding-tool-install';

interface ResolvedPipeline {
  agent: AgentDocument;
  agentId: string;
  roleCode: string;
  tier: RoleTier;
  provider: ProviderDocument;
  model: ModelRegistryDocument;
  modelKey: string;
  messages: Array<{ role: string; content: string | Array<{ type: string; [key: string]: unknown }> }>;
  routingReason: string;
  quotaExceeded: boolean;
  memoryDegraded: boolean;
  provenance?: ConnectorProvenance;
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
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    @Inject(MESSAGE_BUS) private readonly messageBus: MessageBus,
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

  /** 非流式完成尾段：模型转发 + 路由度量 + usage 回收。 */
  private async completeWith(ctx: ResolvedPipeline, body: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const start = Date.now();

    const result = await this.proxyService.chat(ctx.model, ctx.provider, ctx.messages, {
      maxTokens: body.max_tokens,
      temperature: body.temperature,
      topP: body.top_p,
      stop: body.stop,
    });

    this.emitRoutedMetric(ctx, result.model || ctx.modelKey);
    this.logInjectLatency(start);

    const usage = result.usage
      ? {
          prompt_tokens: result.usage.promptTokens,
          completion_tokens: result.usage.completionTokens,
          total_tokens: result.usage.totalTokens,
        }
      : undefined;

    await this.recordUsage(ctx, result.content, usage);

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

  /** 流式完成尾段：SSE 流式转发 + 路由度量 + usage 回收。 */
  private async streamWith(
    ctx: ResolvedPipeline,
    body: ChatCompletionRequest,
    onChunk: (chunk: ChatCompletionChunk) => void,
  ): Promise<void> {
    const start = Date.now();
    const id = `chatcmpl-${randomUUID()}`;
    const created = Math.floor(Date.now() / 1000);
    const modelKey = ctx.modelKey;

    let fullContent = '';
    const usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number } = {
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
    };

    await this.proxyService.streamChat(ctx.model, ctx.provider, ctx.messages, {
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
      maxTokens: body.max_tokens,
      temperature: body.temperature,
      topP: body.top_p,
      stop: body.stop,
    });

    // 结束 chunk
    onChunk({
      id,
      object: 'chat.completion.chunk',
      created,
      model: modelKey,
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    });

    this.emitRoutedMetric(ctx, modelKey);
    this.logInjectLatency(start);

    // usage 回收（流式 ProxyService 不返回 usage，按内容长度估算 token 不可靠，仅落成本为 0 的明细）
    await this.recordUsage(ctx, fullContent, undefined);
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

    if (requestModel && allowOverride) {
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

    const model = await this.modelRegistryModel
      .findOne({ $or: [{ id: modelKey }, { model: modelKey }] })
      .exec();
    if (!model || model.status === 'disabled') {
      throw new HttpException(`模型不可用: ${modelKey}`, HttpStatus.BAD_REQUEST);
    }

    return { model, modelKey, routingReason };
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
  ): Promise<{ messages: Array<{ role: string; content: string | Array<{ type: string; [key: string]: unknown }> }>; degraded: boolean }> {
    const identityBlock = this.renderIdentityBlock(agent, roleCode);
    const skillBlock = await this.renderSkillBlock(agent, roleCode);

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
   * 该 agent 可注入的 skill 指引块：`Agent.skills` 绑定的 skill + 专属助理角色的入职 skill（按稳定 slug）。
   * 只注入 active 且带正文的 skill，正文受 `SKILL_CONTENT_MAX_INJECT_LENGTH` 截断。
   */
  private async renderSkillBlock(agent: AgentDocument, roleCode: string): Promise<string> {
    const skillIds = (agent.skills || []).map((id) => String(id).trim()).filter(Boolean);
    const slugs = roleCode === ASSISTANT_ROLE_CODE ? [ONBOARDING_SKILL_SLUG] : [];

    const skills = await this.skillModel
      .find({
        status: { $ne: 'disabled' },
        $or: [
          ...(skillIds.length ? [{ id: { $in: skillIds } }] : []),
          ...(slugs.length ? [{ slug: { $in: slugs } }] : []),
        ],
      })
      .select({ name: 1, slug: 1, content: 1 })
      .lean()
      .exec();

    const lines = ['[技能·指引]'];
    for (const skill of skills) {
      const content = String(skill.content || '').trim();
      if (!content) continue;
      const capped = content.length > SKILL_CONTENT_MAX_INJECT_LENGTH
        ? `${content.slice(0, SKILL_CONTENT_MAX_INJECT_LENGTH)}\n…（内容过长已截断）`
        : content;
      lines.push(`### ${skill.name}\n${capped}`);
    }
    return lines.length > 1 ? lines.join('\n') : '';
  }

  private renderIdentityBlock(agent: AgentDocument, roleCode: string): string {
    const parts = [`[记忆·身份内核 v1]`];
    parts.push(`我是 ${agent.name}，角色 ${roleCode || 'unknown'}。${agent.description || ''}`.trim());
    return parts.join('\n');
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
    usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number },
  ): Promise<void> {
    const cost = await this.computeCost(ctx, usage);
    await this.agentMessageModel.create({
      id: randomUUID(),
      runId: `proxy-${randomUUID()}`,
      agentId: ctx.agentId,
      role: 'assistant',
      sequence: 0,
      content,
      status: 'completed',
      modelID: ctx.model.id,
      providerID: String(ctx.provider._id),
      tokens: usage
        ? { input: usage.prompt_tokens, output: usage.completion_tokens, total: usage.total_tokens }
        : undefined,
      cost,
      metadata: {
        source: 'llm-proxy',
        routingReason: ctx.routingReason,
        memoryDegraded: ctx.memoryDegraded,
        ...ctx.provenance?.relayed ? { provenance: ctx.provenance } : {},
      },
      timestamp: new Date(),
    } as unknown as AgentMessage);
  }

  private async computeCost(
    ctx: ResolvedPipeline,
    usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number },
  ): Promise<number | undefined> {
    if (!usage) return undefined;
    const providerName = ctx.model.provider || ctx.model.category || '';
    const pricing = await this.modelPricingService.getPricing(providerName, ctx.model.model);
    if (!pricing) return undefined;
    return this.modelPricingService.calculateCost(pricing, {
      input: usage.prompt_tokens,
      output: usage.completion_tokens,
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
