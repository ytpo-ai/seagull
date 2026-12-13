import { useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';

interface ReasoningRowProps {
  text: string;
}

/** 思考折叠行：默认折叠、点击展开、内容 max-h-48 滚动（中性灰配色，对齐 ToolCallRow）。 */
export const ReasoningRow: React.FC<ReasoningRowProps> = ({ text }) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-lg border border-slate-200/70 bg-slate-50/50">
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {open ? (
          <ChevronDownIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        ) : (
          <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        )}
        <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">思考</span>
        <span className="min-w-0 flex-1 truncate text-sm text-slate-500">{text}</span>
      </button>
      {open ? (
        <div className="border-t border-slate-200/60 px-3 py-2.5">
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">
            {text}
          </pre>
        </div>
      ) : null}
    </div>
  );
};
