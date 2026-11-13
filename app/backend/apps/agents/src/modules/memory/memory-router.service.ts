import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  buildMessageCenterEvent,
  MESSAGE_BUS,
  MESSAGE_CENTER_EVENT_SOURCE_AGENTS,
  type MessageBus,
} from '@libs/infra';
import { AgentHandover, AgentHandoverDocument } from '@agent/schemas/agent-handover.schema';
import {
  MemoryHit,
  MemoryProvider,
  MemoryRecallRequest,
  MemoryScope,
} from './contracts/memory-provider.interface';
import { MemoryProviderRegistry } from './memory-provider.registry';
import { MemoryGuardrailService, RoleTier } from './memory-guardrail.service';

export interface MemoryRecallResult {
  hits: MemoryHit[];
  degraded: boolean;
  degradeReason?: string;
  providerId?: string;
}

interface RecallOutcome {
  hits: MemoryHit[];
  degraded: boolean;
  degradeReason?: string;
}

/**
 * 记忆召回编排 + 降级（CRITICAL #3：降级不静默）+ 岗位交接继承合并（D-026）。
 * M1 只有 mem0 一个 provider；超时/失败 → 返回 degraded 结果（上层只注入身份内核）+ `memory_degraded` 告警。
 * M5：对继承 agent，召回合并「自己引用 + 继承引用」（AGENT_HANDOVER.MD §3），失效引用校验（S2）在 provider 层容错。
 */
@Injectable()
export class MemoryRouterService implements OnModuleInit {
  private readonly logger = new Logger(MemoryRouterService.name);
  private readonly degradedProviders = new Set<string>();

  constructor(
    private readonly registry: MemoryProviderRegistry,
    private readonly guardrail: MemoryGuardrailService,
    private readonly configService: ConfigService,
    @Inject(MESSAGE_BUS) private readonly messageBus: MessageBus,
    @InjectModel(AgentHandover.name) private readonly handoverModel?: Model<AgentHandoverDocument>,
  ) {}

  async onModuleInit(): Promise<void> {
    // 启动期 health 检查：失败 → 标记 degraded + 告警（fail-fast，不静默）
    for (const provider of this.registry.list()) {
      const health = await provider.health().catch(() => ({ ok: false, detail: 'health check threw' }));
      if (!health.ok) {
        this.markDegraded(provider.id, health.detail || 'startup health failed');
        await this.emitMemoryDegraded({
          agentId: '',
          providerId: provider.id,
          reason: health.detail || 'startup health failed',
          phase: 'startup',
        });
      }
    }
  }

  async recall(req: MemoryRecallRequest & { roleTier?: RoleTier }): Promise<MemoryRecallResult> {
    // D-015 scope 权限：先按角色收窄可读 scope
    const readable = this.guardrail.resolveReadableScopes(req.roleTier);
    const scopes = (req.scopes || []).filter((scope) => readable.includes(scope.type));
    if (!scopes.length) {
      return { hits: [], degraded: false };
    }

    const provider = this.registry.get('mem0');
    if (!provider) {
      return { hits: [], degraded: true, degradeReason: 'no memory provider registered' };
    }
    if (this.degradedProviders.has(provider.id)) {
      return { hits: [], degraded: true, degradeReason: `provider ${provider.id} degraded`, providerId: provider.id };
    }

    const timeoutMs = Number(this.configService.get('memory.recall.timeoutMs') || 800);

    // 1) 自己 + team/org 召回（现有路径）
    const own = await this.recallFrom(provider, { ...req, scopes }, timeoutMs);

    // 2) 继承来源的 self scope 召回（D-026 继承合并）
    const inherited = await this.recallInherited(provider, req, scopes, timeoutMs);

    const hits = this.mergeHits(own.hits, inherited.hits);
    return {
      hits,
      degraded: own.degraded || inherited.degraded,
      degradeReason: own.degradeReason || inherited.degradeReason,
      providerId: provider.id,
    };
  }

  // ── 私有 ──

  /** 单次召回（含超时 + 降级标记 + 告警），返回命中与降级状态 */
  private async recallFrom(provider: MemoryProvider, req: MemoryRecallRequest, timeoutMs: number): Promise<RecallOutcome> {
    try {
      const hits = await this.withTimeout(provider.recall(req), timeoutMs);
      this.degradedProviders.delete(provider.id);
      return { hits, degraded: false };
    } catch (error) {
      const reason = this.errMsg(error);
      const isTimeout =
        reason.toLowerCase().includes('timeout') ||
        String((error as { code?: string })?.code || '').toUpperCase() === 'ECONNABORTED';
      this.markDegraded(provider.id, reason);
      await this.emitMemoryDegraded({
        agentId: req.agentId,
        providerId: provider.id,
        reason,
        phase: isTimeout ? 'timeout' : 'error',
      });
      return { hits: [], degraded: true, degradeReason: reason };
    }
  }

  /** 继承来源召回：self scope 指向继承来源 agent（user_id），team/org 不重复查（共享） */
  private async recallInherited(
    provider: MemoryProvider,
    req: MemoryRecallRequest,
    scopes: MemoryScope[],
    timeoutMs: number,
  ): Promise<RecallOutcome> {
    const selfScope = scopes.find((scope) => scope.type === 'self');
    if (!selfScope) {
      return { hits: [], degraded: false };
    }

    const sources = await this.resolveInheritedSourceAgentIds(req.agentId);
    if (!sources.length) {
      return { hits: [], degraded: false };
    }

    const hits: MemoryHit[] = [];
    let degraded = false;
    let degradeReason: string | undefined;
    for (const sourceId of sources) {
      const inheritedReq: MemoryRecallRequest = {
        ...req,
        agentId: sourceId,
        scopes: [{ type: 'self', id: sourceId }],
      };
      const result = await this.recallFrom(provider, inheritedReq, timeoutMs);
      hits.push(...result.hits);
      degraded = degraded || result.degraded;
      if (result.degradeReason) degradeReason = result.degradeReason;
    }
    return { hits, degraded, degradeReason };
  }

  /** 继承来源解析：已完成交接的 fromAgentId 去重列表（S2 失效引用在 provider 层容错） */
  private async resolveInheritedSourceAgentIds(agentId: string): Promise<string[]> {
    if (!this.handoverModel) return [];
    const handovers = await this.handoverModel
      .find({ toAgentId: agentId, status: 'completed' })
      .lean()
      .exec();
    return [...new Set(handovers.map((handover) => handover.fromAgentId).filter(Boolean))];
  }

  /** 按引用去重（继承合并可能命中同一记忆），保序 */
  private mergeHits(...groups: MemoryHit[][]): MemoryHit[] {
    const seen = new Set<string>();
    const merged: MemoryHit[] = [];
    for (const hits of groups) {
      for (const hit of hits) {
        const key = hit.record?.memoryRefId || hit.record?.id || '';
        if (key && seen.has(key)) continue;
        if (key) seen.add(key);
        merged.push(hit);
      }
    }
    return merged;
  }

  private markDegraded(providerId: string, reason: string): void {
    this.degradedProviders.add(providerId);
    this.logger.warn(`[memory_degraded] provider=${providerId} reason=${reason}`);
  }

  private async emitMemoryDegraded(input: {
    agentId: string;
    providerId: string;
    reason: string;
    phase: 'startup' | 'timeout' | 'error';
  }): Promise<void> {
    const alertEnabled = this.configService.get('memory.degraded.alertEnabled') !== false;
    if (!alertEnabled) return;

    const event = buildMessageCenterEvent({
      eventType: 'agent.memory.degraded',
      source: MESSAGE_CENTER_EVENT_SOURCE_AGENTS,
      data: {
        receiverId: this.configService.get('memory.degraded.receiverId') || undefined,
        messageType: 'system_alert',
        title: '记忆服务降级（Mem0 不可用）',
        content: `记忆 provider「${input.providerId}」${
          input.phase === 'startup' ? '启动期健康检查失败' : '召回失败'
        }，已降级为仅身份内核注入。原因：${input.reason}`,
        bizKey: `memory-degraded:${input.providerId}:${input.phase}:${Date.now()}`,
        priority: 'high',
        extra: {
          agentId: input.agentId,
          providerId: input.providerId,
          phase: input.phase,
          reason: input.reason,
        },
      },
    });

    try {
      await this.messageBus.publish('message-center.events', { payload: event });
    } catch (error) {
      this.logger.warn(`Publish memory degraded event failed: ${this.errMsg(error)}`);
    }
  }

  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`recall timeout after ${ms}ms`)), ms);
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }

  private errMsg(error: unknown): string {
    return error instanceof Error ? error.message : String(error || 'unknown');
  }
}
