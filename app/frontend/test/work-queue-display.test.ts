import { describe, expect, it } from 'bun:test';
import {
  ACTION_LABELS,
  STATUS_LABELS,
  historyStatusOf,
  isEditableStatus,
  statusBadgeVariant,
  statusText,
} from '../src/lib/work-queue-display';
import type { WorkItem } from '../src/services/workQueueService';

const base = { status: 'done' } as Pick<WorkItem, 'status' | 'resolution'>;

describe('work-queue-display（REQ-0277）', () => {
  it('done 终态按 resolution 合并为单一状态文案与徽标', () => {
    expect(statusText({ ...base, resolution: 'accepted' })).toBe('已验收');
    expect(statusBadgeVariant({ ...base, resolution: 'accepted' })).toBe('success');
    expect(statusText({ ...base, resolution: 'rejected' })).toBe('已驳回');
    expect(statusBadgeVariant({ ...base, resolution: 'rejected' })).toBe('error');
  });

  it('cancelled 状态文案统一为已归档', () => {
    expect(STATUS_LABELS.cancelled).toBe('已归档');
    expect(statusText({ status: 'cancelled' })).toBe('已归档');
  });

  it('仅 pending / in-progress 允许编辑（bot-completed 及之后禁止）', () => {
    expect(isEditableStatus('pending')).toBe(true);
    expect(isEditableStatus('in-progress')).toBe(true);
    expect(isEditableStatus('bot-completed')).toBe(false);
    expect(isEditableStatus('awaiting-review')).toBe(false);
    expect(isEditableStatus('done')).toBe(false);
    expect(isEditableStatus('cancelled')).toBe(false);
  });

  it('run 动作文案为执行且推断为 in-progress（REQ-0280）', () => {
    expect(ACTION_LABELS.run).toBe('执行');
    expect(
      historyStatusOf({
        action: 'run',
        at: '2026-12-30T00:00:00.000Z',
        source: 'system',
        actorType: 'bot',
        actorId: 'bot-1',
      }),
    ).toBe('in-progress');
  });
});
