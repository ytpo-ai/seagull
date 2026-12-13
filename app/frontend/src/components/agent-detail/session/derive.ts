import {
  AgentRuntimeSession,
  AgentRuntimeSessionMessage,
  AgentRuntimeSessionPart,
} from '../../../services/agentService';
import { getSessionMessageText } from '../utils';

/**
 * Agent Session 详情的纯前端派生层：把后端返回的 `messages + parts`
 * 聚合为「turn → step → tool call」层级，并计算缓存命中率与汇总读数。
 *
 * 后端零改动：数据全部由 `GET /agents/runtime/sessions/:id` 已返回的
 * `messages`（含 turn/stepIndex/tokens）与 `parts`（含 type/toolCallId/
 * startedAt/endedAt）派生而来，缺失字段统一容错为 null（UI 显示 `—`）。
 */

export type StepStatus = 'pending' | 'running' | 'completed' | 'error';

export interface SessionToolCall {
  toolCallId: string;
  toolId: string;
  toolName: string;
  status: string;
  input?: unknown;
  output?: unknown;
  error?: string;
  startedAt: number | null;
  endedAt: number | null;
  durationMs: number | null;
}

export interface SessionStep {
  key: string;
  turn: number;
  stepIndex: number;
  status: StepStatus;
  isRunning: boolean;
  messages: AgentRuntimeSessionMessage[];
  reasoningParts: AgentRuntimeSessionPart[];
  textParts: AgentRuntimeSessionPart[];
  toolCalls: SessionToolCall[];
  reply: string;
  inputTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  cacheHitPercent: number | null;
  toolDurationMs: number | null;
  totalDurationMs: number | null;
  startedAt: number | null;
  endedAt: number | null;
}

export interface SessionTurn {
  turn: number;
  trigger: string;
  triggerIsAuto: boolean;
  reply: string;
  messages: AgentRuntimeSessionMessage[];
  steps: SessionStep[];
  reasoningCount: number;
  toolCallCount: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  cacheHitPercent: number | null;
  toolDurationMs: number | null;
  totalDurationMs: number | null;
  status: StepStatus;
  startedAt: number | null;
  endedAt: number | null;
}

export interface SessionSummary {
  turns: number;
  steps: number;
  toolCalls: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cacheRead: number;
  cacheWrite: number;
  cacheHitPercent: number | null;
  totalCost: number | null;
  totalDurationMs: number | null;
}

export type TrajectoryKind = 'system' | 'user' | 'reasoning' | 'assistant' | 'tool' | 'error';

export interface TrajectoryRecord {
  id: string;
  kind: TrajectoryKind;
  turn: number;
  stepIndex: number | null;
  label: string;
  toolCallId?: string;
  toolCall?: SessionToolCall;
  error?: boolean;
  /** 瞬时记录（如 user 输入）：无 duration，但概览图以 1px 标记展示。 */
  instantaneous?: boolean;
  startedAt: number | null;
  endedAt: number | null;
  durationMs: number | null;
}

interface TokenAgg {
  input: number | null;
  output: number | null;
  reasoning: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  total: number | null;
}

const toNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const toTime = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = value instanceof Date ? value.getTime() : new Date(value as string).getTime();
  return Number.isFinite(parsed) ? parsed : null;
};

const addNullable = (acc: number | null, value: number | null): number | null =>
  value === null ? acc : (acc ?? 0) + value;

const sumNullable = (values: Array<number | null>): number | null => {
  let acc: number | null = null;
  for (const value of values) acc = addNullable(acc, value);
  return acc;
};

const minNullable = (values: Array<number | null>): number | null => {
  let min: number | null = null;
  for (const value of values) {
    if (value === null) continue;
    min = min === null ? value : Math.min(min, value);
  }
  return min;
};

const maxNullable = (values: Array<number | null>): number | null => {
  let max: number | null = null;
  for (const value of values) {
    if (value === null) continue;
    max = max === null ? value : Math.max(max, value);
  }
  return max;
};

/** 缓存命中率（百分数）：cacheRead / (input + cacheRead + cacheWrite)，分母为 0 → null。 */
export const cacheHitPercent = (
  tokens?: { input?: number; cacheRead?: number; cacheWrite?: number } | null,
): number | null => {
  if (!tokens) return null;
  const input = toNumber(tokens.input) ?? 0;
  const cacheRead = toNumber(tokens.cacheRead) ?? 0;
  const cacheWrite = toNumber(tokens.cacheWrite) ?? 0;
  const denominator = input + cacheRead + cacheWrite;
  if (denominator <= 0) return null;
  return (cacheRead / denominator) * 100;
};

const sumTokens = (messages: AgentRuntimeSessionMessage[]): TokenAgg => {
  const agg: TokenAgg = { input: null, output: null, reasoning: null, cacheRead: null, cacheWrite: null, total: null };
  for (const message of messages) {
    const tokens = message.tokens;
    if (!tokens) continue;
    agg.input = addNullable(agg.input, toNumber(tokens.input));
    agg.output = addNullable(agg.output, toNumber(tokens.output));
    agg.reasoning = addNullable(agg.reasoning, toNumber(tokens.reasoning));
    agg.cacheRead = addNullable(agg.cacheRead, toNumber(tokens.cacheRead));
    agg.cacheWrite = addNullable(agg.cacheWrite, toNumber(tokens.cacheWrite));
    agg.total = addNullable(agg.total, toNumber(tokens.total));
  }
  return agg;
};

const toMessageTime = (message: AgentRuntimeSessionMessage): number | null => toTime(message.timestamp);

const compareMessages = (a: AgentRuntimeSessionMessage, b: AgentRuntimeSessionMessage): number => {
  const stepDelta = (a.stepIndex ?? 0) - (b.stepIndex ?? 0);
  if (stepDelta !== 0) return stepDelta;
  const sequenceDelta = (a.sequence ?? 0) - (b.sequence ?? 0);
  if (sequenceDelta !== 0) return sequenceDelta;
  const at = toMessageTime(a);
  const bt = toMessageTime(b);
  if (at !== null && bt !== null && at !== bt) return at - bt;
  if (at !== null && bt === null) return -1;
  if (at === null && bt !== null) return 1;
  return 0;
};

const prettifyToolName = (toolId: string | undefined): string => {
  const raw = String(toolId || '').trim();
  if (!raw) return '工具调用';
  const segments = raw.split(/[./:]/).filter(Boolean);
  return segments[segments.length - 1] || raw;
};

const isToolCallJson = (text: string): boolean => {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return (trimmed.startsWith('[') || trimmed.startsWith('{')) && /"tool_call"|"name"\s*:/.test(trimmed);
};

/** 后端旧数据回退正文占位（`[思考]` / `[工具调用]`）：不应作为回复正文展示。 */
const isPlaceholderText = (text: string): boolean => {
  const trimmed = text.trim();
  return trimmed.startsWith('[思考]') || trimmed.startsWith('[工具调用]');
};

const messageText = (message: AgentRuntimeSessionMessage): string => {
  const text = getSessionMessageText(message);
  return text && text !== '-' ? text : '';
};

const partText = (part: AgentRuntimeSessionPart): string => {
  if (typeof part.content === 'string' && part.content.trim()) return part.content;
  if (typeof part.input === 'string' && part.input.trim()) return part.input;
  if (typeof part.output === 'string' && part.output.trim()) return part.output;
  return '';
};

const resolveStatus = (statuses: Array<string | undefined>): StepStatus => {
  const set = statuses.filter(Boolean) as string[];
  if (set.includes('error')) return 'error';
  if (set.includes('streaming') || set.includes('running') || set.includes('pending')) return 'running';
  return 'completed';
};

const buildToolCalls = (
  toolCallParts: AgentRuntimeSessionPart[],
  toolResultParts: AgentRuntimeSessionPart[],
): SessionToolCall[] => {
  const resultsByCallId = new Map<string, AgentRuntimeSessionPart[]>();
  for (const part of toolResultParts) {
    if (!part.toolCallId) continue;
    const list = resultsByCallId.get(part.toolCallId) || [];
    list.push(part);
    resultsByCallId.set(part.toolCallId, list);
  }

  return toolCallParts.map((call) => {
    const callId = call.toolCallId || call.id;
    const result = callId ? resultsByCallId.get(callId)?.[0] : undefined;
    const startedAt = toTime(call.startedAt) ?? toTime(call.timestamp);
    const endedAt = result
      ? toTime(result.endedAt) ?? toTime(result.timestamp)
      : toTime(call.endedAt) ?? toTime(call.timestamp);
    const durationMs = startedAt !== null && endedAt !== null && endedAt >= startedAt ? endedAt - startedAt : null;
    return {
      toolCallId: callId,
      toolId: String(call.toolId || ''),
      toolName: prettifyToolName(call.toolId),
      status: result?.status || call.status,
      input: call.input !== undefined ? call.input : (call.content || undefined),
      output: result ? (result.output !== undefined ? result.output : (result.content || undefined)) : undefined,
      error: call.error || result?.error,
      startedAt,
      endedAt,
      durationMs,
    };
  });
};

const buildStep = (
  turn: number,
  stepIndex: number,
  messages: AgentRuntimeSessionMessage[],
  partsByMessage: Map<string, AgentRuntimeSessionPart[]>,
): SessionStep => {
  const parts = messages.flatMap((message) => partsByMessage.get(message.id) || []);
  const reasoningParts = parts.filter((part) => part.type === 'reasoning');
  const textParts = parts.filter((part) => part.type === 'text');
  const toolCalls = buildToolCalls(
    parts.filter((part) => part.type === 'tool_call'),
    parts.filter((part) => part.type === 'tool_result'),
  );

  const tokenAgg = sumTokens(messages);
  const toolDurationMs = sumNullable(toolCalls.map((call) => call.durationMs));

  const stepStartParts = parts.filter((part) => part.type === 'step_start');
  const stepFinishParts = parts.filter((part) => part.type === 'step_finish');
  const stepStart = minNullable(stepStartParts.map((part) => toTime(part.startedAt) ?? toTime(part.timestamp)));
  const stepFinish = maxNullable(stepFinishParts.map((part) => toTime(part.endedAt) ?? toTime(part.timestamp)));
  const messageStart = minNullable(messages.map(toMessageTime));
  const messageEnd = maxNullable(messages.map(toMessageTime));
  const startedAt = stepStart ?? messageStart;
  const endedAt = stepFinish ?? messageEnd;
  const totalDurationMs = startedAt !== null && endedAt !== null && endedAt >= startedAt ? endedAt - startedAt : null;

  const status = resolveStatus([...messages.map((message) => message.status), ...parts.map((part) => part.status)]);

  const fromParts = textParts.map(partText).filter(Boolean).join('\n').trim();
  const fromMessages = messages
    .filter((message) => message.role === 'assistant')
    .map(messageText)
    .filter((text) => text && !isToolCallJson(text) && !isPlaceholderText(text))
    .join('\n')
    .trim();

  return {
    key: `turn-${turn}-step-${stepIndex}`,
    turn,
    stepIndex,
    status,
    isRunning: status === 'running',
    messages,
    reasoningParts,
    textParts,
    toolCalls,
    reply: fromParts || fromMessages,
    inputTokens: tokenAgg.input,
    outputTokens: tokenAgg.output,
    reasoningTokens: tokenAgg.reasoning,
    cacheRead: tokenAgg.cacheRead,
    cacheWrite: tokenAgg.cacheWrite,
    cacheHitPercent: cacheHitPercent({
      input: tokenAgg.input ?? 0,
      cacheRead: tokenAgg.cacheRead ?? 0,
      cacheWrite: tokenAgg.cacheWrite ?? 0,
    }),
    toolDurationMs,
    totalDurationMs,
    startedAt,
    endedAt,
  };
};

/** relay 旧数据兜底：按 sequence/时间顺序给 assistant 消息重排递增 stepIndex（1-based，对齐运行时/connector-event 约定）。 */
const renumberAssistantSteps = (sorted: AgentRuntimeSessionMessage[]): AgentRuntimeSessionMessage[] => {
  let next = 1;
  return sorted.map((message) => (message.role === 'assistant' ? { ...message, stepIndex: next++ } : message));
};

const buildTurn = (
  turn: number,
  messages: AgentRuntimeSessionMessage[],
  partsByMessage: Map<string, AgentRuntimeSessionPart[]>,
): SessionTurn => {
  const sorted = [...messages].sort(compareMessages);

  const trigger = sorted
    .filter((message) => message.role === 'user')
    .map(messageText)
    .filter(Boolean)
    .join('\n')
    .trim();

  // relay 旧数据兜底：非 user 消息 stepIndex 全 0 时，按 sequence/时间顺序给 assistant 消息重排递增 stepIndex（1-based，对齐运行时/connector-event 约定）。
  const nonUserMessages = sorted.filter((message) => message.role !== 'user');
  const allStepIndexZero =
    nonUserMessages.length > 0 &&
    nonUserMessages.every((message) => (typeof message.stepIndex === 'number' ? message.stepIndex : 0) === 0);
  const sortedWithSteps = allStepIndexZero ? renumberAssistantSteps(sorted) : sorted;

  const stepMessagesByIndex = new Map<number, AgentRuntimeSessionMessage[]>();
  for (const message of sortedWithSteps) {
    if (message.role === 'user') continue;
    const stepIndex = typeof message.stepIndex === 'number' ? message.stepIndex : 0;
    const list = stepMessagesByIndex.get(stepIndex) || [];
    list.push(message);
    stepMessagesByIndex.set(stepIndex, list);
  }

  const steps: SessionStep[] = [];
  for (const [stepIndex, stepMessages] of [...stepMessagesByIndex.entries()].sort((a, b) => a[0] - b[0])) {
    steps.push(buildStep(turn, stepIndex, stepMessages, partsByMessage));
  }

  const tokenAgg = sumTokens(sorted);
  const toolCallCount = steps.reduce((count, step) => count + step.toolCalls.length, 0);
  const reasoningCount = steps.reduce((count, step) => count + step.reasoningParts.length, 0);
  const toolDurationMs = sumNullable(steps.map((step) => step.toolDurationMs));
  const startedAt = minNullable(steps.map((step) => step.startedAt)) ?? minNullable(sorted.map(toMessageTime));
  const endedAt = maxNullable(steps.map((step) => step.endedAt)) ?? maxNullable(sorted.map(toMessageTime));
  const totalDurationMs = startedAt !== null && endedAt !== null && endedAt >= startedAt ? endedAt - startedAt : null;

  const reply = steps.map((step) => step.reply).filter(Boolean).join('\n').trim();

  return {
    turn,
    trigger,
    triggerIsAuto: !trigger,
    reply,
    messages: sortedWithSteps,
    steps,
    reasoningCount,
    toolCallCount,
    inputTokens: tokenAgg.input,
    outputTokens: tokenAgg.output,
    cacheRead: tokenAgg.cacheRead,
    cacheWrite: tokenAgg.cacheWrite,
    cacheHitPercent: cacheHitPercent({
      input: tokenAgg.input ?? 0,
      cacheRead: tokenAgg.cacheRead ?? 0,
      cacheWrite: tokenAgg.cacheWrite ?? 0,
    }),
    toolDurationMs,
    totalDurationMs,
    status: resolveStatus(steps.map((step) => step.status)),
    startedAt,
    endedAt,
  };
};

/** 由 `messages + parts` 派生按 turn 分组的会话轨迹层级。 */
export const deriveSessionTurns = (
  messages: AgentRuntimeSessionMessage[] | undefined,
  parts: AgentRuntimeSessionPart[] | undefined,
): SessionTurn[] => {
  const messageArr = messages || [];
  const partArr = parts || [];

  const partsByMessage = new Map<string, AgentRuntimeSessionPart[]>();
  for (const part of partArr) {
    if (!part.messageId) continue;
    const list = partsByMessage.get(part.messageId) || [];
    list.push(part);
    partsByMessage.set(part.messageId, list);
  }

  const turnMap = new Map<number, AgentRuntimeSessionMessage[]>();
  for (const message of messageArr) {
    const turn = typeof message.turn === 'number' ? message.turn : 0;
    const list = turnMap.get(turn) || [];
    list.push(message);
    turnMap.set(turn, list);
  }

  return [...turnMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([turnNumber, turnMessages]) => buildTurn(turnNumber, turnMessages, partsByMessage));
};

/** 会话级汇总读数（汇总条）。 */
export const deriveSessionSummary = (
  turns: SessionTurn[],
  session?: AgentRuntimeSession | null,
): SessionSummary => {
  const inputTokens = turns.reduce((acc, turn) => acc + (turn.inputTokens ?? 0), 0);
  const outputTokens = turns.reduce((acc, turn) => acc + (turn.outputTokens ?? 0), 0);
  const reasoningTokens = turns.reduce(
    (acc, turn) => acc + turn.steps.reduce((s, step) => s + (step.reasoningTokens ?? 0), 0),
    0,
  );
  const cacheRead = turns.reduce((acc, turn) => acc + (turn.cacheRead ?? 0), 0);
  const cacheWrite = turns.reduce((acc, turn) => acc + (turn.cacheWrite ?? 0), 0);

  let totalTokens = inputTokens + outputTokens + reasoningTokens;
  const sessionTotal = toNumber(session?.totalTokens?.total);
  if (sessionTotal !== null && sessionTotal > totalTokens) totalTokens = sessionTotal;

  return {
    turns: turns.length,
    steps: turns.reduce((acc, turn) => acc + turn.steps.length, 0),
    toolCalls: turns.reduce((acc, turn) => acc + turn.toolCallCount, 0),
    inputTokens,
    outputTokens,
    reasoningTokens,
    totalTokens,
    cacheRead,
    cacheWrite,
    cacheHitPercent: cacheHitPercent({ input: inputTokens, cacheRead, cacheWrite }),
    totalCost: toNumber(session?.totalCost),
    totalDurationMs: sumNullable(turns.map((turn) => turn.totalDurationMs)),
  };
};

const partDuration = (part: AgentRuntimeSessionPart): number | null => {
  const startedAt = toTime(part.startedAt) ?? toTime(part.timestamp);
  const endedAt = toTime(part.endedAt);
  return startedAt !== null && endedAt !== null && endedAt >= startedAt ? endedAt - startedAt : null;
};

/** 由 turns 派生轨迹记录流（概览图 + 台账共用）。 */
export const deriveTrajectory = (turns: SessionTurn[]): TrajectoryRecord[] => {
  const records: TrajectoryRecord[] = [];

  for (const turn of turns) {
    for (const message of turn.messages) {
      if (message.role !== 'system') continue;
      records.push({
        id: message.id || `system-${message.sequence}-${turn.turn}`,
        kind: 'system',
        turn: turn.turn,
        stepIndex: typeof message.stepIndex === 'number' ? message.stepIndex : null,
        label: messageText(message) || '系统消息',
        startedAt: toMessageTime(message),
        endedAt: null,
        durationMs: null,
      });
    }

    if (turn.trigger) {
      records.push({
        id: `turn-${turn.turn}-user`,
        kind: 'user',
        turn: turn.turn,
        stepIndex: null,
        label: turn.trigger,
        instantaneous: true,
        startedAt: turn.startedAt,
        endedAt: null,
        durationMs: null,
      });
    }

    for (const step of turn.steps) {
      for (const part of step.reasoningParts) {
        records.push({
          id: part.id,
          kind: 'reasoning',
          turn: turn.turn,
          stepIndex: step.stepIndex,
          label: partText(part) || '思考',
          startedAt: toTime(part.startedAt) ?? toTime(part.timestamp),
          endedAt: toTime(part.endedAt),
          durationMs: partDuration(part),
        });
      }
      for (const part of step.textParts) {
        records.push({
          id: part.id,
          kind: 'assistant',
          turn: turn.turn,
          stepIndex: step.stepIndex,
          label: partText(part) || '回复',
          startedAt: toTime(part.startedAt) ?? toTime(part.timestamp),
          endedAt: toTime(part.endedAt),
          durationMs: partDuration(part),
        });
      }
      for (const call of step.toolCalls) {
        const isError = call.status === 'error' || !!call.error;
        records.push({
          id: `tool-${call.toolCallId}`,
          kind: isError ? 'error' : 'tool',
          turn: turn.turn,
          stepIndex: step.stepIndex,
          label: call.toolName,
          toolCallId: call.toolCallId,
          toolCall: call,
          error: isError,
          startedAt: call.startedAt,
          endedAt: call.endedAt,
          durationMs: call.durationMs,
        });
      }
    }
  }

  return records;
};
