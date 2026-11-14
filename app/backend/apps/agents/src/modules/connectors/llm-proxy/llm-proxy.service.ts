import { Inject, Injectable, Logger, UnauthorizedException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';
import { AgentRole, AgentRoleDocument } from '../../../schemas/agent-role.schema';
import { Provider, ProviderDocument } from '../../../schemas/provider.schema';
import { ModelRegistry, ModelRegistryDocument } from '../../../schemas/model-registry.schema';
import { AgentMessage, AgentMessageDocument } from '../../../schemas/agent-message.schema';
import { AgentApiKeyService } from '../../agent-api-keys/agent-api-key.service';
import { MemoryRouterService } from '../../memory/memory-router.service';
import { MemoryScope, MemoryTier } from '../../memory/contracts/memory-provider.interface';
import { ProxyService } from '../../proxy';
import { ModelPricingService } from '../../models/model-pricing.service';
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
    private readonly memoryRouter: MemoryRouterService,
    private readonly proxyService: ProxyService,
    private readonly modelPricingService: ModelPricingService,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(AgentRole.name) private readonly agentRoleModel: Model<AgentRoleDocument>,
    @InjectModel(Provider.name) private readonly providerModel: Model<ProviderDocument>,
    @InjectModel(ModelRegistry.name) private readonly modelRegistryModel: Model<ModelRegistryDocument>,
    @InjectModel(AgentMessage.name) private readonly agentMessageModel: Model<AgentMessageDocument>,
    @Inject(MESSAGE_BUS) private readonly messageBus: MessageBus,
  ) {}

  /** 非流式完成（内部完成 usage 回收，返回 OpenAI-compatible 响应） */
  async complete(agentApiKey: string, body: ChatCompletionRequest, provenance?: ConnectorProvenance): Promise<ChatCompletionResponse> {
    const ctx = await this.resolvePipeline(agentApiKey, body, provenance);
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
    // 1. 鉴权
    const auth = await this.agentApiKeyService.resolveAgentByKey(agentApiKey);
    if (!auth) {
      throw new UnauthorizedException('Invalid Agent API Key');
    }
    const agent = await this.findAgent(auth.agentId);
    if (!agent || agent.isActive === false) {
      throw new UnauthorizedException('Agent not found or inactive');
    }

    const role = await this.agentRoleModel.findOne({ id: agent.roleId }).lean().exec();
    const roleCode = String(role?.code || '').trim();
    const tier = resolveRoleTier(roleCode);

    // 2. 渠道解析
    const provider = await this.resolveProvider(agent);

    // 3. 额度校验（B5：只告警不阻断）
    const quotaExceeded = await this.checkQuota(auth.agentId, agent);

    // 4. 记忆注入
    const { messages, degraded } = await this.injectMemory(agent, roleCode, tier, body.messages);

    // 5. 模型路由
    const { model, modelKey, routingReason } = await this.routeModel(agent, tier, body.model);

    return {
      agent,
      agentId: auth.agentId,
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

  private async injectMemory(
    agent: AgentDocument,
    roleCode: string,
    tier: RoleTier,
    messages: ChatCompletionMessage[],
  ): Promise<{ messages: Array<{ role: string; content: string | Array<{ type: string; [key: string]: unknown }> }>; degraded: boolean }> {
    const identityBlock = this.renderIdentityBlock(agent, roleCode);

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

    const prefix = [identityBlock, memoryBlock].filter(Boolean).join('\n\n');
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
