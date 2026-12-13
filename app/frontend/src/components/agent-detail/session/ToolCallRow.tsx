import { useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import type { SessionToolCall } from './derive';
import { formatDuration, stringifyJson } from './format';

interface ToolCallRowProps {
  toolCall: SessionToolCall;
}

/** 工具调用可展开行：参数（input）+ 结果（output），对话 / 轨迹 Tab 共用同款样式。 */
export const ToolCallRow: React.FC<ToolCallRowProps> = ({ toolCall }) => {
  const [open, setOpen] = useState(false);
  const hasError = toolCall.status === 'error' || !!toolCall.error;

  return (
    <div className="rounded-lg border border-amber-200/70 bg-amber-50/40">
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {open ? (
          <ChevronDownIcon className="h-3.5 w-3.5 shrink-0 text-amber-500" />
        ) : (
          <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-amber-500" />
        )}
        <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-500">工具</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-amber-900">{toolCall.toolName}</span>
        <span className="shrink-0 text-xs tabular-nums text-amber-600">{formatDuration(toolCall.durationMs)}</span>
        {hasError ? (
          <span className="inline-flex shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
            失败
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="space-y-2 border-t border-amber-100 px-3 py-2.5">
          <div>
            <p className="text-[11px] font-medium text-amber-600">参数</p>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-white/70 p-2 text-[11px] leading-relaxed text-slate-700 ring-1 ring-amber-100">
              {stringifyJson(toolCall.input)}
            </pre>
          </div>
          <div>
            <p className="text-[11px] font-medium text-amber-600">结果</p>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-white/70 p-2 text-[11px] leading-relaxed text-slate-700 ring-1 ring-amber-100">
              {stringifyJson(toolCall.output)}
            </pre>
          </div>
          {toolCall.error ? <p className="text-xs text-rose-600">{toolCall.error}</p> : null}
        </div>
      ) : null}
    </div>
  );
};
