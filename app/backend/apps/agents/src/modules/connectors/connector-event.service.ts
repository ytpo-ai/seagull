import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { ConnectorEvent, ConnectorEventDocument } from '../../schemas/connector-event.schema';
import { AgentActionLog, AgentActionLogDocument } from '../../schemas/agent-action-log.schema';
import { AgentMessage, AgentMessageDocument } from '../../schemas/agent-message.schema';
import { AgentPart, AgentPartDocument } from '../../schemas/agent-part.schema';
import { AgentSession, AgentSessionDocument } from '../../schemas/agent-session.schema';
import { ConnectorSessionService } from './connector-session.service';
import { WorkQueueService } from '../work-queue/work-queue.service';
import type { ConnectorEventProvenance, IngestResult } from './contracts/connector-event.types';

const FLUSH_WINDOW_MS = 30_000;

/** 消息内 role 的排序权重（用于 sequence 推导，保证 system < user < assistant）。 */
const ROLE_ORDER: Record<string, number> = { system: 0, user: 1, assistant: 2, tool: 3 };

interface PendingRunFlush {
  agentId: string;
  timer: NodeJS.Timeout;
}

/**
 * SDK 事件上报服务（AGENT_CONNECTOR_PROTOCOL.MD §6）。
 * - eventId 幂等（S2）：Mongo 唯一索引去重，重复上报不重复计数/不重复触发。
 * - 来源校验（B4）：复用 Agent Key 鉴权 + session 归属校验（ConnectorSessionService.assertOwnedSession）。
 * - run.complete / turn.complete 冲刷屏障（B2）：complete 到达后 30s 窗口聚合末批 usage，再触发下游。
 * - 去向（REQ-0225）：以 connector_events 为权威轨迹源，全量重建 `agent_messages + agent_parts`
 *   （system/user/assistant/tool/step/turn 一一对应），工具事件仍落 action-logs 供评价消费。
 */
@Injectable()
export class ConnectorEventService {
  private readonly logger = new Logger(ConnectorEventService.name);
  private readonly pendingRuns = new Map<string, PendingRunFlush>();
  private readonly currentTurn = new Map<string, number>();
  private readonly titledSessions = new Set<string>();

  constructor(
    private readonly connectorSessionService: ConnectorSessionService,
    private readonly workQueueService: WorkQueueService,
    @InjectModel(ConnectorEvent.name) private readonly connectorEventModel: Model<ConnectorEventDocument>,
    @InjectModel(AgentActionLog.name) private readonly actionLogModel: Model<AgentActionLogDocument>,
    @InjectModel(AgentMessage.name) private readonly agentMessageModel: Model<AgentMessageDocument>,
    @InjectModel(AgentPart.name) private readonly agentPartModel: Model<AgentPartDocument>,
    @InjectModel(AgentSession.name) private readonly agentSessionModel: Model<AgentSessionDocument>,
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
        await this.routeToolPart(agentId, sessionId, event.eventId, event.type, event.payload || {});
      } else if (event.type === 'assistant.message') {
        await this.routeAssistantMessage(agentId, sessionId, event.eventId, event.payload || {});
      } else if (event.type === 'llm.usage') {
        // 兼容旧 gateway-reporter / 直连 SDK：仍按 usage 落一条 assistant 消息。
        await this.routeUsageEvent(agentId, sessionId, event.eventId, event.payload || {});
      } else if (event.type === 'system.message') {
        await this.routeSystemMessage(agentId, sessionId, event.eventId, event.payload || {});
      } else if (event.type === 'user.message') {
        await this.routeUserMessage(agentId, sessionId, event.eventId, event.payload || {});
      } else if (event.type === 'step.start' || event.type === 'step.complete') {
        await this.routeStepPart(agentId, sessionId, event.eventId, event.type, event.payload || {});
      } else if (event.type === 'turn.start') {
        const turn = toNum(event.payload?.turn);
        if (Number.isFinite(turn)) this.currentTurn.set(sessionId, turn);
      } else if (event.type === 'turn.complete' || event.type === 'run.complete') {
        this.scheduleRunFlush(agentId, sessionId, event.eventId);
        // REQ-0079：rock 任务会话（scenario=task-execution）在 complete 时收尾，供「执行中任务数」统计。
        if (scenario === 'task-execution') {
          await this.connectorSessionService.completeSession(agentId, sessionId);
          // REQ-0099：bot 执行完成 → 工作队列条目 in-progress → bot-completed（幂等，仅 in-progress 生效）
          if (taskId) {
            await this.workQueueService.markBotCompleted(taskId, agentId);
          }
        }
      }
      // 其余 session.* / step.* / llm.request / llm.routed：仅落原始事件，供 M4 下游消费
    } catch (error) {
      this.logger.warn(
        `Route event failed: sessionId=${sessionId} eventId=${event.eventId} type=${event.type} reason=${this.errMsg(error)}`,
      );
    }
  }

  // ---- 轨迹重建：system / user / assistant 消息 ----

  private async routeSystemMessage(
    agentId: string,
    sessionId: string,
    eventId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const turn = numOr(payload.turn, 0);
    const step = numOr(payload.step, 0);
    const content = String(payload.text ?? payload.content ?? '');
    await this.agentMessageModel.create({
      id: eventId,
      runId: String(payload.runId || sessionId),
      agentId,
      sessionId,
      role: 'system',
      sequence: sequenceOf(turn, step, 'system'),
      content,
      status: 'completed',
      turn,
      stepIndex: step,
      metadata: {
        source: 'connector-event',
        type: 'system.message',
        ...(typeof payload.form === 'string' ? { form: payload.form } : {}),
      },
      timestamp: new Date(),
    } as unknown as AgentMessage);
    await this.appendMessageId(agentId, sessionId, eventId);
  }

  private async routeUserMessage(
    agentId: string,
    sessionId: string,
    eventId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const turn = this.currentTurn.get(sessionId) ?? 0;
    const content = String(payload.text ?? payload.content ?? '');
    await this.agentMessageModel.create({
      id: eventId,
      runId: String(payload.runId || sessionId),
      agentId,
      sessionId,
      role: 'user',
      sequence: sequenceOf(turn, 0, 'user'),
      content,
      status: 'completed',
      turn,
      metadata: {
        source: 'connector-event',
        type: 'user.message',
        ...(typeof payload.source === 'string' ? { sourceKind: payload.source } : {}),
        ...(typeof payload.form === 'string' ? { form: payload.form } : {}),
      },
      timestamp: new Date(),
    } as unknown as AgentMessage);
    await this.appendMessageId(agentId, sessionId, eventId);
    // 用第一条真实 user 消息补写会话 title（runtime-context 快照不参与）。
    if (payload.source === 'user') {
      await this.ensureSessionTitle(sessionId, content);
    }
  }

  private async routeAssistantMessage(
    agentId: string,
    sessionId: string,
    eventId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const turn = numOr(payload.turn, 0);
    const step = numOr(payload.step, 0);
    const text = String(payload.text ?? payload.content ?? '');
    const reasoning = typeof payload.reasoning === 'string' ? payload.reasoning.trim() : '';
    const toolCalls = Array.isArray(payload.toolCalls) ? payload.toolCalls : [];
    const tokens = normalizeTokens(payload.tokens);
    const messageId = assistantMessageIdOf(sessionId, turn, step);

    await this.agentMessageModel.create({
      id: messageId,
      runId: String(payload.runId || sessionId),
      agentId,
      sessionId,
      role: 'assistant',
      sequence: sequenceOf(turn, step, 'assistant'),
      content: buildConnectorAssistantContent(text, reasoning, toolCalls),
      status: 'completed',
      turn,
      stepIndex: step,
      tokens,
      cost: typeof payload.cost === 'number' && Number.isFinite(payload.cost) ? payload.cost : undefined,
      finish: toolCalls.length > 0 ? 'tool-calls' : 'stop',
      metadata: {
        source: 'connector-event',
        type: 'assistant.message',
        eventId,
        ...(reasoning ? { reasoning } : {}),
        ...(toolCalls.length ? { toolCalls } : {}),
      },
      timestamp: new Date(),
    } as unknown as AgentMessage);
    await this.appendMessageId(agentId, sessionId, messageId);

    if (reasoning) {
      await this.agentPartModel.create({
        id: `${eventId}:reasoning`,
        runId: String(payload.runId || sessionId),
        messageId,
        sequence: 0,
        type: 'reasoning',
        status: 'completed',
        content: reasoning,
        turn,
        metadata: { source: 'connector-event', type: 'assistant.message' },
        timestamp: new Date(),
      } as unknown as AgentPart);
    }
  }

  // ---- 轨迹重建：tool / step parts ----

  private async routeToolPart(
    agentId: string,
    sessionId: string,
    eventId: string,
    type: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const turn = numOr(payload.turn, 0);
    const step = numOr(payload.step, payload.stepId);
    const messageId = assistantMessageIdOf(sessionId, turn, step);

    if (type === 'tool.call') {
      const name = String(payload.name ?? payload.toolId ?? payload.toolName ?? '');
      const callId = String(payload.callId ?? payload.toolCallId ?? '');
      await this.agentPartModel.create({
        id: eventId,
        runId: String(payload.runId || sessionId),
        messageId,
        sequence: partSequenceOf(step, 'tool_call'),
        type: 'tool_call',
        status: 'completed',
        toolId: name,
        toolCallId: callId || undefined,
        input: parseArguments(payload.arguments ?? payload.args),
        turn,
        metadata: { source: 'connector-event', type: 'tool.call' },
        timestamp: new Date(),
      } as unknown as AgentPart);
    } else {
      const isError = payload.isError === true;
      await this.agentPartModel.create({
        id: eventId,
        runId: String(payload.runId || sessionId),
        messageId,
        sequence: partSequenceOf(step, 'tool_result'),
        type: 'tool_result',
        status: isError ? 'error' : 'completed',
        toolCallId: String(payload.toolCallId ?? payload.toolId ?? ''),
        output: payload.content,
        error: typeof payload.error === 'string' ? payload.error : undefined,
        turn,
        metadata: { source: 'connector-event', type: 'tool.result' },
        timestamp: new Date(),
      } as unknown as AgentPart);
    }
  }

  private async routeStepPart(
    agentId: string,
    sessionId: string,
    eventId: string,
    type: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const turn = numOr(payload.turn, 0);
    const step = numOr(payload.step, payload.stepId);
    await this.agentPartModel.create({
      id: eventId,
      runId: String(payload.runId || sessionId),
      messageId: assistantMessageIdOf(sessionId, turn, step),
      sequence: partSequenceOf(step, type === 'step.start' ? 'step_start' : 'step_finish'),
      type: type === 'step.start' ? 'step_start' : 'step_finish',
      status: 'completed',
      turn,
      metadata: { source: 'connector-event', type },
      timestamp: new Date(),
    } as unknown as AgentPart);
  }

  // ---- 兼容旧事件：tool → action-logs；llm.usage → assistant 消息 ----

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

  // ---- 会话聚合 ----

  private async appendMessageId(agentId: string, sessionId: string, messageId: string): Promise<void> {
    await this.agentSessionModel
      .findOneAndUpdate(
        { id: sessionId },
        {
          $setOnInsert: {
            id: sessionId,
            sessionType: 'chat',
            ownerType: 'agent',
            ownerId: agentId,
            title: 'Chat 会话',
            status: 'active',
            runIds: [],
            memoIds: [],
            messageIds: [],
            metadata: { source: 'connector-event' },
          },
          $addToSet: { messageIds: messageId },
          $set: { lastActiveAt: new Date() },
        },
        { upsert: true },
      )
      .exec();
  }

  /** 用第一条真实 user 消息覆盖会话 title（仅首个真实 user 消息生效，避免后续轮次覆盖）。 */
  private async ensureSessionTitle(sessionId: string, content: string): Promise<void> {
    if (this.titledSessions.has(sessionId)) return;
    const title = sessionTitleOf(content);
    if (title === '') return;
    this.titledSessions.add(sessionId);
    await this.agentSessionModel
      .updateOne({ id: sessionId }, { $set: { title, lastActiveAt: new Date() } })
      .exec();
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

/** 从 user 消息正文推导会话 title：取首个非空行，截断到 60 字符。 */
function sessionTitleOf(content: string): string {
  const firstLine = content
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  return firstLine ? firstLine.slice(0, 60) : '';
}

/** 助手消息落库 content：优先正文；无正文时回退展示思考 / 工具调用，避免落空。 */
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

/** 消息内单调 sequence：turn/step 为主序，role 为次序（system < user < assistant < tool）。 */
function sequenceOf(turn: number, step: number, role: string): number {
  return turn * 1_000_000 + step * 1000 + (ROLE_ORDER[role] ?? 9);
}

/** part 内 sequence：按 step 步序 + part 类型次序。 */
function partSequenceOf(step: number, kind: string): number {
  const kindOrder: Record<string, number> = {
    step_start: 0,
    reasoning: 1,
    tool_call: 2,
    tool_result: 3,
    step_finish: 4,
  };
  return step * 10 + (kindOrder[kind] ?? 9);
}

/** 助手消息的确定性 id：tool/step parts 按 (sessionId, turn, step) 稳定挂载。 */
function assistantMessageIdOf(sessionId: string, turn: number, step: number): string {
  return `${sessionId}:turn-${turn}:step-${step}:assistant`;
}

function toNum(value: unknown): number {
  return Number(value);
}

function numOr(value: unknown, fallback: unknown = 0): number {
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  const f = Number(fallback);
  return Number.isFinite(f) ? f : 0;
}

/** 解析工具参数 JSON 字符串；非 JSON 时回退原始值。 */
function parseArguments(raw: unknown): unknown {
  if (typeof raw !== 'string' || raw.trim() === '') return raw;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

/** 归一化 tokens（REQ-0128 口径：input 为不含缓存输入，缓存单列）。 */
function normalizeTokens(tokens: unknown): AgentMessage['tokens'] | undefined {
  if (typeof tokens !== 'object' || tokens === null) return undefined;
  const t = tokens as Record<string, unknown>;
  const input = toNum(t.input);
  const output = toNum(t.output);
  const reasoning = toNum(t.reasoning);
  const cacheRead = toNum(t.cacheRead);
  const cacheWrite = toNum(t.cacheWrite);
  if (!input && !output && !reasoning && !cacheRead && !cacheWrite) return undefined;
  return {
    input,
    output,
    ...(reasoning ? { reasoning } : {}),
    ...(cacheRead ? { cacheRead } : {}),
    ...(cacheWrite ? { cacheWrite } : {}),
    total: toNum(t.total) || input + output,
  };
}
