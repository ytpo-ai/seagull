import React, { useCallback, useEffect, useState } from 'react';
import { hrEvaluationService, AgentRunEvaluation } from '../services/hrEvaluationService';

const DIM_LABELS: Array<{ key: 'quality' | 'costEfficiency' | 'timeEfficiency'; label: string }> = [
  { key: 'quality', label: '完成质量' },
  { key: 'costEfficiency', label: '成本效率' },
  { key: 'timeEfficiency', label: '时间效率' },
];

const HrEvaluations: React.FC = () => {
  const [items, setItems] = useState<AgentRunEvaluation[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await hrEvaluationService.list(undefined, 1, 100);
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-xl font-semibold text-gray-900 mb-1">Agent 考核</h1>
      <p className="text-sm text-gray-500 mb-4">
        HR 自动考核（3 维：完成质量 / 成本效率 / 时间效率）· 共 {total} 条
      </p>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}

      {loading ? (
        <div className="text-center text-gray-400 py-16">加载中…</div>
      ) : items.length === 0 ? (
        <div className="text-center text-gray-400 py-16">暂无考核记录</div>
      ) : (
        <ul className="space-y-3">
          {items.map((e) => (
            <li key={e.id} className="border rounded-lg p-4 bg-white">
              <div className="flex items-center justify-between">
                <span className="font-medium text-gray-900">{e.agentId}</span>
                <span className="text-sm font-semibold text-blue-700">
                  {Math.round(e.overall * 100)} / 100
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-2">
                {DIM_LABELS.map((d) => (
                  <div key={d.key} className="text-sm">
                    <div className="text-gray-400">{d.label}</div>
                    <div className="text-gray-700">{(e.dimensions[d.key] * 100).toFixed(0)}%</div>
                  </div>
                ))}
              </div>
              {e.feedback?.modelSuggestion && (
                <p className="text-sm text-gray-500 mt-2">💡 {e.feedback.modelSuggestion}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default HrEvaluations;
