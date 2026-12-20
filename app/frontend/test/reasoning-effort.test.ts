import { describe, expect, it } from 'bun:test';
import { parseAgentJson } from '../src/components/agents/agent-json';
import {
  formatReasoningEffortLabel,
  normalizeReasoningEffort,
  REASONING_EFFORTS,
} from '../src/components/agents/reasoning';

const buildAgentJson = (reasoning?: Record<string, unknown>): string =>
  JSON.stringify({
    name: '测试 Bot',
    roleId: 'role-developer',
    model: {
      id: 'model-1',
      name: '测试模型',
      provider: 'openai',
      model: 'gpt-test',
      ...(reasoning ? { reasoning } : {}),
    },
  });

describe('bot 推理等级收敛为 4 档', () => {
  it('仅暴露 low / medium / high / xhigh', () => {
    expect([...REASONING_EFFORTS]).toEqual(['low', 'medium', 'high', 'xhigh']);
  });

  it('非 4 档值（none / minimal / 空值）归一为空，表示跟随模型', () => {
    expect(normalizeReasoningEffort('none')).toBe('');
    expect(normalizeReasoningEffort('minimal')).toBe('');
    expect(normalizeReasoningEffort(undefined)).toBe('');
    expect(normalizeReasoningEffort('high')).toBe('high');
  });

  it('详情页展示：未启用或历史 none / minimal 显示跟随模型', () => {
    expect(formatReasoningEffortLabel(false, 'high')).toBe('跟随模型');
    expect(formatReasoningEffortLabel(true, 'none')).toBe('跟随模型');
    expect(formatReasoningEffortLabel(true, 'minimal')).toBe('跟随模型');
    expect(formatReasoningEffortLabel(true, 'xhigh')).toBe('xhigh');
  });

  it('JSON 导入仅接受 4 档 effort，none / minimal 归一为空', () => {
    const high = parseAgentJson(buildAgentJson({ enabled: true, effort: 'high' }));
    expect(high.ok).toBe(true);
    if (high.ok) {
      expect(high.payload.model.reasoning).toEqual({ enabled: true, effort: 'high' });
    }

    const none = parseAgentJson(buildAgentJson({ enabled: true, effort: 'none' }));
    expect(none.ok).toBe(true);
    if (none.ok) {
      expect(none.payload.model.reasoning).toEqual({ enabled: true });
    }

    const minimal = parseAgentJson(buildAgentJson({ enabled: true, effort: 'minimal' }));
    expect(minimal.ok).toBe(true);
    if (minimal.ok) {
      expect(minimal.payload.model.reasoning?.effort).toBeUndefined();
    }
  });
});
