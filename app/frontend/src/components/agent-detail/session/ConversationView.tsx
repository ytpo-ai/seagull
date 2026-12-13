import { useMemo, useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { MarkdownPreview } from '../../ui';
import { ReasoningRow } from './ReasoningRow';
import { ToolCallRow } from './ToolCallRow';
import type { SessionToolCall, SessionTurn } from './derive';
import { formatDuration } from './format';

interface ConversationViewProps {
  turns: SessionTurn[];
}

type ProcessItem =
  | { kind: 'reasoning'; key: string; text: string }
  | { kind: 'tool'; key: string; toolCall: SessionToolCall };

/** 对话 Tab：单列 turn 时间线，只读历史（无输入框）。 */
export const ConversationView: React.FC<ConversationViewProps> = ({ turns }) => {
  const [manualOpen, setManualOpen] = useState<Record<number, boolean>>({});

  const processItemsByTurn = useMemo(() => {
    const map = new Map<number, ProcessItem[]>();
    for (const turn of turns) {
      const items: ProcessItem[] = [];
      // 按 step 顺序展开：每步内「思考 → 工具调用」，与轨迹 Tab 的台账顺序保持一致。
      for (const step of turn.steps) {
        for (const part of step.reasoningParts) {
          const text = (typeof part.content === 'string' ? part.content : '').trim();
          if (text) items.push({ kind: 'reasoning', key: part.id, text });
        }
        for (const toolCall of step.toolCalls) {
          items.push({ kind: 'tool', key: toolCall.toolCallId, toolCall });
        }
      }
      map.set(turn.turn, items);
    }
    return map;
  }, [turns]);

  return (
    <div className="space-y-6">
      {turns.map((turn) => {
        const processItems = processItemsByTurn.get(turn.turn) || [];
        const hasProcess = processItems.length > 0;
        const isOpen = manualOpen[turn.turn] ?? turn.status === 'running';

        return (
          <div key={turn.turn} className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-500">第 {turn.turn} 轮</span>
              {turn.status === 'running' ? (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-700">进行中</span>
              ) : turn.status === 'error' ? (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-700">异常</span>
              ) : null}
            </div>

            {turn.trigger ? (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-blue-50 px-4 py-2.5 text-sm leading-relaxed text-blue-900 ring-1 ring-blue-200/60">
                  <p className="mb-0.5 text-[11px] font-medium text-blue-400">用户</p>
                  <div className="max-h-40 overflow-y-auto">
                    <p className="whitespace-pre-wrap break-words">{turn.trigger}</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex justify-end">
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-600 ring-1 ring-blue-200/60">自动触发</span>
              </div>
            )}

            {hasProcess ? (
              <div className="space-y-2">
                <button
                  onClick={() => setManualOpen((prev) => ({ ...prev, [turn.turn]: !isOpen }))}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  {isOpen ? <ChevronDownIcon className="h-3.5 w-3.5" /> : <ChevronRightIcon className="h-3.5 w-3.5" />}
                  <span>
                    思考 {turn.reasoningCount} · 工具 {turn.toolCallCount} · 用时 {formatDuration(turn.totalDurationMs)}
                  </span>
                </button>
                {isOpen ? (
                  <div className="space-y-2 pl-2">
                    {processItems.map((item) =>
                      item.kind === 'reasoning' ? (
                        <ReasoningRow key={item.key} text={item.text} />
                      ) : (
                        <ToolCallRow key={item.key} toolCall={item.toolCall} />
                      ),
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex justify-start">
              {turn.reply ? (
                <MarkdownPreview source={turn.reply} />
              ) : (
                <p className="text-slate-400">{turn.status === 'running' ? '…' : '（无回复）'}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
