import { useMemo, useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { ToolCallRow } from './ToolCallRow';
import type { SessionStep, SessionSummary, SessionTurn } from './derive';
import { formatDuration, formatIntWithPrefix } from './format';

interface StatsViewProps {
  turns: SessionTurn[];
  summary: SessionSummary;
}

const summarizeExecution = (step: SessionStep): string => {
  const counts = new Map<string, number>();
  for (const toolCall of step.toolCalls) {
    counts.set(toolCall.toolName, (counts.get(toolCall.toolName) || 0) + 1);
  }
  const parts = [...counts.entries()].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name));
  if (parts.length) return parts.join(' · ');
  if (step.reply) return '文本回复';
  return '—';
};

/** 总用时组合条 v1：只画「工具 / 其余」两段。 */
const DurationBar: React.FC<{ totalMs: number | null; toolMs: number | null }> = ({ totalMs, toolMs }) => {
  if (totalMs === null || totalMs === undefined || !Number.isFinite(totalMs) || totalMs <= 0) {
    return <span className="text-xs text-slate-300">—</span>;
  }
  const tool = toolMs !== null && Number.isFinite(toolMs) ? Math.min(toolMs, totalMs) : 0;
  const rest = totalMs - tool;
  const toolPct = totalMs > 0 ? (tool / totalMs) * 100 : 0;
  const restPct = 100 - toolPct;
  return (
    <div className="flex h-2 w-24 overflow-hidden rounded-full bg-slate-100">
      {toolPct > 0 ? <div className="h-full bg-amber-400" style={{ width: `${toolPct}%` }} title={`工具 ${formatDuration(tool)}`} /> : null}
      {restPct > 0 ? <div className="h-full bg-slate-300" style={{ width: `${restPct}%` }} title={`其余 ${formatDuration(rest)}`} /> : null}
    </div>
  );
};

/** 统计 Tab：轮次 / 步骤两级用量与耗时表。 */
export const StatsView: React.FC<StatsViewProps> = ({ turns, summary }) => {
  const [expandedTurns, setExpandedTurns] = useState<Record<number, boolean>>({});
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [showTotal, setShowTotal] = useState(false);

  const allExpanded = useMemo(
    () => turns.length > 0 && turns.every((turn) => expandedTurns[turn.turn] === true),
    [turns, expandedTurns],
  );

  const toggleAll = () => {
    if (allExpanded) {
      setExpandedTurns({});
      setExpandedSteps({});
    } else {
      const next: Record<number, boolean> = {};
      for (const turn of turns) next[turn.turn] = true;
      setExpandedTurns(next);
    }
  };

  const renderTokens = (value: number | null, isRunning: boolean) => formatIntWithPrefix(value, isRunning ? '≥' : '');
  const renderDuration = (value: number | null, isRunning: boolean) =>
    value === null || value === undefined ? '—' : `${isRunning ? '≥' : ''}${formatDuration(value)}`;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-400">
          共 {summary.turns} 轮 · {summary.steps} 步骤 · {summary.toolCalls} 次工具调用
        </p>
        <div className="flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-500">
            <input
              type="checkbox"
              checked={showTotal}
              onChange={(e) => setShowTotal(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
            />
            显示合计行
          </label>
          <button
            onClick={toggleAll}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            {allExpanded ? '折叠全部' : '展开全部'}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200/60">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/60 text-left text-xs text-slate-400">
              <th className="px-3 py-2.5 font-medium">轮次 / 步骤</th>
              <th className="px-3 py-2.5 font-medium">触发</th>
              <th className="px-3 py-2.5 font-medium">执行内容</th>
              <th className="px-3 py-2.5 text-right font-medium">上下文</th>
              <th className="px-3 py-2.5 text-right font-medium">输出</th>
              <th className="px-3 py-2.5 text-right font-medium">缓存命中</th>
              <th className="px-3 py-2.5 text-right font-medium">工具用时</th>
              <th className="px-3 py-2.5 text-right font-medium">总用时</th>
            </tr>
          </thead>
          <tbody>
            {turns.map((turn) => {
              const isTurnOpen = expandedTurns[turn.turn] === true;
              return (
                <TurnRowGroup
                  key={turn.turn}
                  turn={turn}
                  isOpen={isTurnOpen}
                  onToggle={() => setExpandedTurns((prev) => ({ ...prev, [turn.turn]: !isTurnOpen }))}
                  renderTokens={renderTokens}
                  renderDuration={renderDuration}
                >
                  {isTurnOpen
                    ? turn.steps.map((step) => {
                        const stepKey = step.key;
                        const isStepOpen = expandedSteps[stepKey] === true;
                        return (
                          <StepRowGroup
                            key={stepKey}
                            step={step}
                            isOpen={isStepOpen}
                            onToggle={() => setExpandedSteps((prev) => ({ ...prev, [stepKey]: !isStepOpen }))}
                            renderTokens={renderTokens}
                            renderDuration={renderDuration}
                          />
                        );
                      })
                    : null}
                </TurnRowGroup>
              );
            })}
            {showTotal ? (
              <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-medium text-slate-700">
                <td className="px-3 py-2.5">合计</td>
                <td className="px-3 py-2.5">—</td>
                <td className="px-3 py-2.5">—</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatIntWithPrefix(summary.inputTokens)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatIntWithPrefix(summary.outputTokens)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{summary.cacheHitPercent === null ? '—' : `${Math.round(summary.cacheHitPercent)}%`}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatDuration(summary.totalDurationMs)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatIntWithPrefix(summary.totalTokens)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface TurnRowGroupProps {
  turn: SessionTurn;
  isOpen: boolean;
  onToggle: () => void;
  renderTokens: (value: number | null, isRunning: boolean) => string;
  renderDuration: (value: number | null, isRunning: boolean) => string;
  children?: React.ReactNode;
}

const TurnRowGroup: React.FC<TurnRowGroupProps> = ({
  turn,
  isOpen,
  onToggle,
  renderTokens,
  renderDuration,
  children,
}) => {
  const isRunning = turn.status === 'running';
  return (
    <>
      <tr className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
        <td className="px-3 py-2.5">
          <button onClick={onToggle} className="inline-flex items-center gap-1 text-left font-medium text-slate-700">
            {isOpen ? <ChevronDownIcon className="h-3.5 w-3.5 text-slate-400" /> : <ChevronRightIcon className="h-3.5 w-3.5 text-slate-400" />}
            第 {turn.turn} 轮
          </button>
        </td>
        <td className="max-w-[220px] truncate px-3 py-2.5 text-slate-500" title={turn.trigger}>
          {turn.trigger || (turn.triggerIsAuto ? '自动触发' : '—')}
        </td>
        <td className="px-3 py-2.5 text-slate-500">
          {turn.toolCallCount > 0 ? `工具 ×${turn.toolCallCount}` : turn.reply ? '文本回复' : '—'}
        </td>
        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{renderTokens(turn.inputTokens, isRunning)}</td>
        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{renderTokens(turn.outputTokens, isRunning)}</td>
        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
          {turn.cacheHitPercent === null ? '—' : `${Math.round(turn.cacheHitPercent)}%`}
        </td>
        <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">{renderDuration(turn.toolDurationMs, isRunning)}</td>
        <td className="px-3 py-2.5">
          <div className="flex items-center justify-end gap-2">
            <DurationBar totalMs={turn.totalDurationMs} toolMs={turn.toolDurationMs} />
            <span className="tabular-nums text-slate-700">{renderDuration(turn.totalDurationMs, isRunning)}</span>
          </div>
        </td>
      </tr>
      {children}
    </>
  );
};

interface StepRowGroupProps {
  step: SessionStep;
  isOpen: boolean;
  onToggle: () => void;
  renderTokens: (value: number | null, isRunning: boolean) => string;
  renderDuration: (value: number | null, isRunning: boolean) => string;
}

const StepRowGroup: React.FC<StepRowGroupProps> = ({ step, isOpen, onToggle, renderTokens, renderDuration }) => {
  const isRunning = step.isRunning;
  return (
    <>
      <tr className="border-b border-slate-100 bg-slate-50/40 last:border-0">
        <td className="px-3 py-2 pl-8">
          <button onClick={onToggle} className="inline-flex items-center gap-1 text-left text-slate-600">
            {step.toolCalls.length > 0 ? (
              isOpen ? <ChevronDownIcon className="h-3.5 w-3.5 text-slate-400" /> : <ChevronRightIcon className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <span className="h-3.5 w-3.5" />
            )}
            步骤 {step.stepIndex}
          </button>
        </td>
        <td className="px-3 py-2 text-slate-400">—</td>
        <td className="px-3 py-2 text-slate-500">{summarizeExecution(step)}</td>
        <td className="px-3 py-2 text-right tabular-nums text-slate-700">{renderTokens(step.inputTokens, isRunning)}</td>
        <td className="px-3 py-2 text-right tabular-nums text-slate-700">{renderTokens(step.outputTokens, isRunning)}</td>
        <td className="px-3 py-2 text-right tabular-nums text-slate-700">
          {step.cacheHitPercent === null ? '—' : `${Math.round(step.cacheHitPercent)}%`}
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-slate-500">{renderDuration(step.toolDurationMs, isRunning)}</td>
        <td className="px-3 py-2">
          <div className="flex items-center justify-end gap-2">
            <DurationBar totalMs={step.totalDurationMs} toolMs={step.toolDurationMs} />
            <span className="tabular-nums text-slate-700">{renderDuration(step.totalDurationMs, isRunning)}</span>
          </div>
        </td>
      </tr>
      {isOpen && step.toolCalls.length > 0 ? (
        <tr className="border-b border-slate-100 bg-slate-50/30 last:border-0">
          <td colSpan={8} className="px-3 py-2 pl-8">
            <div className="space-y-2">
              {step.toolCalls.map((toolCall) => (
                <ToolCallRow key={toolCall.toolCallId} toolCall={toolCall} />
              ))}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
};
