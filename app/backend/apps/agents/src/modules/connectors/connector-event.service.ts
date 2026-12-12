import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { ConnectorEvent, ConnectorEventDocument } from '../../schemas/connector-event.schema';
import { AgentActionLog, AgentActionLogDocument } from '../../schemas/agent-action-log.schema';
import { AgentMessage, AgentMessageDocument } from '../../schemas/agent-message.schema';
import { ConnectorSessionService } from './connector-session.service';
import { WorkQueueService } from '../work-queue/work-queue.service';
import type { ConnectorEventProvenance, IngestResult } from './contracts/connector-event.types';

const FLUSH_WINDOW_MS = 30_000;

interface PendingRunFlush {
  agentId: string;
  timer: NodeJS.Timeout;
}

/**
 * SDK 事件上报服务（AGENT_CONNECTOR_PROTOCOL.MD §6）。
 * - eventId 幂等（S2）：Mongo 唯一索引去重，重复上报不重复计数/不重复触发。
 * - 来源校验（B4）：复用 Agent Key 鉴权 + session 归属校验（ConnectorSessionService.assertOwnedSession）。
 * - run.complete 冲刷屏障（B2）：complete 到达后 30s 窗口聚合末批 llm.usage，再触发下游。
 * - 去向：tool.* → action-logs；llm.usage → usage 聚合；run.complete → 冲刷后触发（M4 评价入口预留）。
 */
@Injectable()
export class ConnectorEventService {
  private readonly logger = new Logger(ConnectorEventService.name);
  private readonly pendingRuns = new Map<string, PendingRunFlush>();

  constructor(
    private readonly connectorSessionService: ConnectorSessionService,
    private readonly workQueueService: WorkQueueService,
    @InjectModel(ConnectorEvent.name) private readonly connectorEventModel: Model<ConnectorEventDocument>,
    @InjectModel(AgentActionLog.name) private readonly actionLogModel: Model<AgentActionLogDocument>,
    @InjectModel(AgentMessage.name) private readonly agentMessageModel: Model<AgentMessageDocument>,
  ) {}

  async ingest(
    agentId: string,
    sessionId: string,
    events: Array<{ eventId: string; type: string; timestamp: string; payload?: Record<string, unknown> }>,
    provenance?: ConnectorEventProvenance,
  ): Promise<IngestResult> {
    // B4 来源校验：session 归属校验（鉴权已由 controller 完成）；session.taskId 回填到事件供任务详情查询
    const session = await this.connectorSessionService.assertOwnedSession(agentId, sessionId);

    const result: IngestResult = { accepted: 0, duplicates: 0, rejected: 0, eventIds: [] };

    for (const event of events) {
      if (!event?.eventId || !event?.type) {
        result.rejected += 1;
        continue;
      }
      const stored = await this.tryStoreEvent(agentId, sessionId, event, provenance, session.taskId);
      if (!stored) {
        result.duplicates += 1;
        continue;
      }

      await this.routeEvent(agentId, sessionId, session.scenario, event, session.taskId);
      result.accepted += 1;
      result.eventIds.push(event.eventId);
    }

    return result;
  }

  // ---- 存储 + 幂等 ----

  private async tryStoreEvent(
    agentId: string,
    sessionId: string,
    event: { eventId: string; type: string; timestamp: string; payload?: Record<string, unknown> },
    provenance?: ConnectorEventProvenance,
    taskId?: string,
  ): Promise<boolean> {
    try {
      await this.connectorEventModel.create({
        eventId: event.eventId,
        sessionId,
        agentId,
        type: event.type,
        timestamp: event.timestamp || new Date().toISOString(),
        payload: event.payload || {},
        ...(taskId ? { taskId } : {}),
        ...(provenance?.employeeId ? { employeeId: provenance.employeeId } : {}),
        ...(provenance?.connectorClientId ? { connectorClientId: provenance.connectorClientId } : {}),
        relayed: Boolean(provenance?.relayed),
        status: 'stored',
      });
      return true;
    } catch (error) {
      if (this.isDuplicateKey(error)) {
        return false;
      }
      throw error;
    }
  }

  // ---- 去向路由 ----

  private async routeEvent(
    agentId: string,
    sessionId: string,
    scenario: string,
    event: { eventId: string; type: string; payload?: Record<string, unknown> },
    taskId?: string,
  ): Promise<void> {
    try {
      if (event.type === 'tool.call' || event.type === 'tool.result') {
        await this.routeToolEvent(agentId, sessionId, scenario, event.eventId, event.type, event.payload || {});
      } else if (event.type === 'llm.usage') {
        await this.routeUsageEvent(agentId, sessionId, event.eventId, event.payload || {});
      } else if (event.type === 'run.complete') {
        this.scheduleRunFlush(agentId, sessionId, event.eventId);
        // REQ-0079：rock 任务会话（scenario=task-execution）在 run.complete 时收尾，供「执行中任务数」统计。
        if (scenario === 'task-execution') {
          await this.connectorSessionService.completeSession(agentId, sessionId);
          // REQ-0099：bot 执行完成 → 工作队列条目 in-progress → bot-completed（幂等，仅 in-progress 生效）
          if (taskId) {
            await this.workQueueService.markBotCompleted(taskId, agentId);
          }
        }
      }
      // session.* / step.* / llm.request / llm.routed：仅落原始事件，供 M4 下游消费
    } catch (error) {
      this.logger.warn(
        `Route event failed: sessionId=${sessionId} eventId=${event.eventId} type=${event.type} reason=${this.errMsg(error)}`,
      );
    }
  }

  private async routeToolEvent(
    agentId: string,
    sessionId: string,
    scenario: string,
    eventId: string,
    type: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.actionLogModel.create({
      id: randomUUID(),
      agentId,
      contextType: scenario === 'plan' ? 'orchestration' : 'chat',
      contextId: sessionId,
      action: type,
      sourceEventId: eventId,
      details: payload,
      timestamp: new Date(),
    });
    await this.connectorEventModel.updateOne({ eventId }, { $set: { status: 'routed' } }).exec();
  }

  private async routeUsageEvent(
    agentId: string,
    sessionId: string,
    eventId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const tokens = (payload.tokens || {}) as {
      input?: number;
      output?: number;
      reasoning?: number;
      cacheRead?: number;
      cacheWrite?: number;
    };
    const cost = Number(payload.cost);
    const reasoning = typeof payload.reasoning === 'string' ? payload.reasoning : undefined;
    const toolCalls = Array.isArray(payload.toolCalls) ? payload.toolCalls : undefined;

    await this.agentMessageModel.create({
      id: eventId,
      runId: String(payload.runId || sessionId),
      agentId,
      sessionId,
      role: 'assistant',
      sequence: 0,
      content: buildConnectorAssistantContent(String(payload.content ?? ''), reasoning, toolCalls),
      status: 'completed',
      tokens: {
        input: Number(tokens.input || 0),
        output: Number(tokens.output || 0),
        reasoning: Number(tokens.reasoning || 0),
        cacheRead: Number(tokens.cacheRead || 0),
        cacheWrite: Number(tokens.cacheWrite || 0),
        total: Number(tokens.input || 0) + Number(tokens.output || 0),
      },
      cost: Number.isFinite(cost) ? cost : undefined,
      metadata: {
        source: 'connector-event',
        type: 'llm.usage',
        model: payload.model,
        providerId: payload.providerId,
        ...(reasoning ? { reasoning } : {}),
        ...(toolCalls?.length ? { toolCalls } : {}),
      },
      timestamp: new Date(),
    } as unknown as AgentMessage);
    await this.connectorEventModel.updateOne({ eventId }, { $set: { status: 'routed' } }).exec();
  }

  // ---- run.complete 冲刷屏障（B2） ----

  private scheduleRunFlush(agentId: string, sessionId: string, runEventId: string): void {
    if (this.pendingRuns.has(sessionId)) {
      // 同 session 已有 pending 冲刷（重复 run.complete 幂等），不重复调度
      return;
    }
    const timer = setTimeout(() => {
      void this.flushRunComplete(agentId, sessionId, runEventId).finally(() => {
        this.pendingRuns.delete(sessionId);
      });
    }, FLUSH_WINDOW_MS);
    timer.unref?.();
    this.pendingRuns.set(sessionId, { agentId, timer });
  }

  private async flushRunComplete(agentId: string, sessionId: string, runEventId: string): Promise<void> {
    // 30s 窗口后聚合该 session 末批 llm.usage（B2：防 run.complete 先到导致评价成本失真）
    const usageDocs = await this.connectorEventModel
      .find({ sessionId, agentId, type: 'llm.usage' })
      .lean()
      .exec();

    const totalCost = usageDocs.reduce((sum, e) => sum + Number((e.payload as { cost?: number })?.cost || 0), 0);
    const usageCount = usageDocs.length;

    // 写 run.completed 标记（sourceEventId=runEventId 幂等），供 M4 评价/记忆整理消费
    await this.actionLogModel.create({
      id: randomUUID(),
      agentId,
      contextType: 'orchestration',
      contextId: sessionId,
      action: 'run.completed',
      sourceEventId: runEventId,
      details: { sessionId, usageCount, totalCost: Number(totalCost.toFixed(6)) },
      timestamp: new Date(),
    });

    this.logger.log(
      `[run.complete.flushed] session=${sessionId} usageCount=${usageCount} totalCost=${totalCost.toFixed(6)}`,
    );
  }

  // ---- helpers ----

  private isDuplicateKey(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: number }).code === 11000
    );
  }

  private errMsg(error: unknown): string {
    return error instanceof Error ? error.message : String(error || 'unknown');
  }
}

/** 组装 connector 事件落库的助手 content：优先正文，无正文时回退思考 / 工具调用。 */
function buildConnectorAssistantContent(
  content: string,
  reasoning?: string,
  toolCalls?: unknown[],
): string {
  const text = content.trim();
  if (text) return text;
  const parts: string[] = [];
  if (reasoning?.trim()) parts.push(`[思考]\n${reasoning.trim()}`);
  const calls = (toolCalls ?? [])
    .map((call) => {
      const c = call as Record<string, unknown>;
      const name = String(c.name ?? '').trim();
      if (!name) return '';
      const args = c.arguments !== undefined && c.arguments !== null ? String(c.arguments).trim() : '';
      return args ? `${name}\n${args}` : name;
    })
    .filter(Boolean);
  if (calls.length) parts.push(`[工具调用]\n${calls.join('\n')}`);
  return parts.join('\n\n');
}
