import {
  DashboardService,
  startOfDayShanghai,
  startOfWeekShanghai,
  startOfMonthShanghai,
} from './dashboard.service';

describe('DashboardService 时间桶边界（Asia/Shanghai, UTC+8）', () => {
  const now = new Date('2026-11-27T10:00:00.000Z'); // 上海 11-27 18:00（周五）

  it('startOfDayShanghai 归一化到上海当日 00:00', () => {
    expect(startOfDayShanghai(now).toISOString()).toBe('2026-11-26T16:00:00.000Z');
  });

  it('startOfWeekShanghai 归一化到上海本周一 00:00', () => {
    expect(startOfWeekShanghai(now).toISOString()).toBe('2026-11-22T16:00:00.000Z');
  });

  it('startOfMonthShanghai 归一化到上海本月 1 日 00:00', () => {
    expect(startOfMonthShanghai(now).toISOString()).toBe('2026-10-31T16:00:00.000Z');
  });
});

describe('DashboardService.getOverview', () => {
  function buildService(overrides: {
    sessionModel?: any;
    workItemModel?: any;
    llmLogModel?: any;
    agentModel?: any;
  } = {}) {
    const sessionModel = overrides.sessionModel || { countDocuments: async () => 0 };
    const workItemModel = overrides.workItemModel || {
      countDocuments: async () => 0,
      find: () => ({ select: () => ({ lean: () => ({ exec: async () => [] }) }) }),
    };
    const llmLogModel = overrides.llmLogModel || { aggregate: async () => [] };
    const agentModel = overrides.agentModel || {
      find: () => ({ select: () => ({ lean: () => ({ exec: async () => [] }) }) }),
    };
    return new DashboardService(sessionModel, workItemModel, llmLogModel, agentModel);
  }

  it('按状态聚合任务（started/accepted/assigned）并按本月任务数降序，汇总 totals', async () => {
    const now = new Date('2026-11-27T10:00:00.000Z');
    const items = [
      // bot-a：今日完成并验收通过
      { executorId: 'bot-a', status: 'done', resolution: 'accepted', createdAt: '2026-11-27T02:00:00.000Z' },
      // bot-a：本周执行中
      { executorId: 'bot-a', status: 'in-progress', resolution: undefined, createdAt: '2026-11-24T00:00:00.000Z' },
      // bot-b：本月分配但未处理（pending）→ 只计 assigned
      { executorId: 'bot-b', status: 'pending', resolution: undefined, createdAt: '2026-11-10T00:00:00.000Z' },
      // bot-b：已取消 → 不计
      { executorId: 'bot-b', status: 'cancelled', resolution: undefined, createdAt: '2026-11-10T00:00:00.000Z' },
      // bot-c：本月 done 但驳回 → 计 started + assigned，不计 accepted
      { executorId: 'bot-c', status: 'done', resolution: 'rejected', createdAt: '2026-11-10T00:00:00.000Z' },
    ];

    const sessionModel = { countDocuments: async () => 1 }; // active 会话
    const workItemModel = {
      countDocuments: async () => 2, // in-progress 任务
      find: () => ({ select: () => ({ lean: () => ({ exec: async () => items }) }) }),
    };
    const llmLogModel = {
      aggregate: async (pipeline: any[]) => {
        const match = pipeline[0]?.$match;
        if (match?.botName) return [];
        if (match?.timestamp) {
          return [{ _id: 'bot-a', todayTokens: 100, weekTokens: 200, monthTokens: 300 }];
        }
        return [];
      },
    };
    const agentModel = {
      find: () => ({
        select: () => ({
          lean: () => ({
            exec: async () => [
              { id: 'bot-a', name: 'A' },
              { id: 'bot-b', name: 'B' },
              { id: 'bot-c', name: 'C' },
            ],
          }),
        }),
      }),
    };

    const service = buildService({ sessionModel, workItemModel, llmLogModel, agentModel });
    const result = await service.getOverview(now);

    expect(result.counts.runningTasks).toBe(3); // 2 in-progress + 1 active 会话

    // byBot 按本月 started 任务数降序：bot-a(2) > bot-c(1)；bot-b started=0 被过滤
    expect(result.byBot.map((b) => b.botId)).toEqual(['bot-a', 'bot-c']);
    expect(result.byBot[0].month).toEqual({ tasks: 2, tokens: 300 });
    expect(result.byBot[0].today).toEqual({ tasks: 1, tokens: 100 });
    expect(result.byBot[1].month).toEqual({ tasks: 1, tokens: 0 });

    // totals：started/token 由 byBot 汇总，accepted/assigned 由全量 work_items 汇总
    expect(result.totals.today).toEqual({ tasks: 1, tokens: 100, accepted: 1, assigned: 1 });
    expect(result.totals.week).toEqual({ tasks: 2, tokens: 200, accepted: 1, assigned: 2 });
    expect(result.totals.month).toEqual({ tasks: 3, tokens: 300, accepted: 1, assigned: 4 });
  });

  it('无数据时返回空 byBot 与零 totals', async () => {
    const service = buildService();
    const result = await service.getOverview(new Date('2026-11-27T10:00:00.000Z'));
    expect(result.counts.runningTasks).toBe(0);
    expect(result.byBot).toEqual([]);
    expect(result.totals.month).toEqual({ tasks: 0, tokens: 0, accepted: 0, assigned: 0 });
  });
});
