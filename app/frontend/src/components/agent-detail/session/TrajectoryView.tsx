import { useMemo, useState } from 'react';
import { ReasoningRow } from './ReasoningRow';
import { ToolCallRow } from './ToolCallRow';
import type { TrajectoryKind, TrajectoryRecord } from './derive';
import { formatDuration } from './format';

interface TrajectoryViewProps {
  trajectory: TrajectoryRecord[];
}

const KIND_META: Record<TrajectoryKind, { label: string; dotClass: string; barClass: string }> = {
  system: { label: '系统', dotClass: 'bg-slate-400', barClass: 'bg-slate-400' },
  user: { label: '用户', dotClass: 'bg-blue-500', barClass: 'bg-blue-500' },
  reasoning: { label: '思考', dotClass: 'bg-slate-300', barClass: 'bg-slate-400' },
  assistant: { label: '回复', dotClass: 'bg-primary-500', barClass: 'bg-primary-500' },
  tool: { label: '工具', dotClass: 'bg-amber-500', barClass: 'bg-amber-500' },
  error: { label: '错误', dotClass: 'bg-rose-500', barClass: 'bg-rose-500' },
};

type LaneKey = 'input' | 'think' | 'tool';
const LANES: Array<{ key: LaneKey; label: string }> = [
  { key: 'input', label: '输入' },
  { key: 'think', label: '思考+回复' },
  { key: 'tool', label: '工具' },
];

const laneOf = (record: TrajectoryRecord): LaneKey => {
  if (record.kind === 'user') return 'input';
  if (record.kind === 'tool' || (record.kind === 'error' && record.toolCallId)) return 'tool';
  return 'think';
};

const LANE_LABEL_WIDTH = 'w-16';

/** 轨迹 Tab：顶部概览图（按耗时画块）+ 下方 turn/step 台账。 */
export const TrajectoryView: React.FC<TrajectoryViewProps> = ({ trajectory }) => {
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const chart = useMemo(() => {
    const plotted = trajectory.filter(
      (record) =>
        record.startedAt !== null &&
        (record.instantaneous === true || (record.durationMs !== null && record.durationMs > 0)),
    );
    if (plotted.length === 0) return null;

    const minStart = Math.min(...plotted.map((record) => record.startedAt as number));
    const maxEnd = Math.max(
      ...plotted.map((record) => (record.endedAt ?? (record.startedAt as number) + (record.durationMs ?? 0))),
    );
    const total = Math.max(1, maxEnd - minStart);

    return { plotted, minStart, total };
  }, [trajectory]);

  const turns = useMemo(() => {
    const map = new Map<number, TrajectoryRecord[]>();
    for (const record of trajectory) {
      const list = map.get(record.turn) || [];
      list.push(record);
      map.set(record.turn, list);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [trajectory]);

  const focusRecord = (id: string) => {
    setFocusedId(id);
    const el = document.getElementById(`ledger-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-3 text-sm font-semibold text-slate-800">执行概览</p>
        {!chart ? (
          <div className="rounded-xl border-2 border-dashed border-slate-200 p-8 text-center">
            <p className="text-sm text-slate-400">无计时数据</p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200/60 bg-slate-50/40 p-4">
            {LANES.map((lane) => (
              <div key={lane.key} className="flex items-center gap-3 py-1">
                <span className={`${LANE_LABEL_WIDTH} shrink-0 text-right text-xs text-slate-400`}>{lane.label}</span>
                <div className="relative h-5 flex-1 rounded bg-slate-100">
                  {chart.plotted
                    .filter((record) => laneOf(record) === lane.key)
                    .map((record) => {
                      const left = (((record.startedAt as number) - chart.minStart) / chart.total) * 100;
                      const isInstant = record.instantaneous === true;
                      const width = isInstant ? 0 : Math.max(0.6, ((record.durationMs as number) / chart.total) * 100);
                      const meta = KIND_META[record.kind];
                      return (
                        <button
                          key={record.id}
                          onClick={() => focusRecord(record.id)}
                          title={`${meta.label} · ${record.label} · ${isInstant ? '瞬时' : formatDuration(record.durationMs)}`}
                          className={`absolute top-0 h-full rounded ${meta.barClass} opacity-80 transition-opacity hover:opacity-100`}
                          style={isInstant ? { left: `${left}%`, width: '2px', minWidth: '2px' } : { left: `${left}%`, width: `${width}%` }}
                        />
                      );
                    })}
                </div>
              </div>
            ))}
            <div className="mt-2 flex items-center justify-end gap-3 text-[11px] text-slate-400">
              <span>色块长度 = 实际耗时</span>
              <span>点击色块定位台账</span>
            </div>
          </div>
        )}
      </div>

      <div>
        <p className="mb-3 text-sm font-semibold text-slate-800">执行台账</p>
        {trajectory.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-slate-200 p-8 text-center">
            <p className="text-sm text-slate-400">暂无轨迹记录</p>
          </div>
        ) : (
          <div className="space-y-5">
            {turns.map(([turn, records]) => (
              <div key={turn}>
                <p className="mb-2 text-xs font-medium text-slate-500">第 {turn} 轮</p>
                <div className="space-y-1.5">
                  {records.map((record) => {
                    const meta = KIND_META[record.kind];
                    const isFocused = focusedId === record.id;

                    if (record.toolCall) {
                      return (
                        <div
                          key={record.id}
                          id={`ledger-${record.id}`}
                          className={isFocused ? 'rounded-lg ring-2 ring-primary-300' : 'rounded-lg'}
                        >
                          <div className="mb-1 flex items-center gap-2 px-1 text-[11px] text-slate-400">
                            <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                            <span>
                              第 {record.turn} 轮{record.stepIndex !== null ? ` · 步骤 ${record.stepIndex}` : ''}
                            </span>
                          </div>
                          <ToolCallRow toolCall={record.toolCall} />
                        </div>
                      );
                    }

                    if (record.kind === 'reasoning') {
                      return (
                        <div
                          key={record.id}
                          id={`ledger-${record.id}`}
                          className={isFocused ? 'rounded-lg ring-2 ring-primary-300' : 'rounded-lg'}
                        >
                          <div className="mb-1 flex items-center gap-2 px-1 text-[11px] text-slate-400">
                            <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                            <span>
                              第 {record.turn} 轮{record.stepIndex !== null ? ` · 步骤 ${record.stepIndex}` : ''}
                            </span>
                            <span className="ml-auto shrink-0 text-xs tabular-nums text-slate-500">
                              {formatDuration(record.durationMs)}
                            </span>
                          </div>
                          <ReasoningRow text={record.label} />
                        </div>
                      );
                    }

                    return (
                      <div
                        key={record.id}
                        id={`ledger-${record.id}`}
                        className={`flex items-center gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2 transition-all ${
                          isFocused ? 'border-primary-300 ring-2 ring-primary-100' : 'hover:border-slate-200'
                        }`}
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`} />
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
                          {meta.label}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm text-slate-700" title={record.label}>
                          {record.label}
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          第 {record.turn} 轮{record.stepIndex !== null ? ` · 步骤 ${record.stepIndex}` : ''}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-slate-500">{formatDuration(record.durationMs)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
