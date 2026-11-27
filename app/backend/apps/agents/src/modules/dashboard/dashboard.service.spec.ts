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
    const sessionModel = overrides.sessionModel || {
      aggregate: async () => [],
      distinct: async () => [],
      countDocuments: async () => 0,
    };
    const workItemModel = overrides.workItemModel || {
      aggregate: async () => [],
      countDocuments: async () => 0,
    };
    const llmLogModel = overrides.llmLogModel || {
      aggregate: async () => [],
    };
    const agentModel = overrides.agentModel || {
      find: () => ({ select: () => ({ lean: () => ({ exec: async () => [] }) }) }),
    };
    return new DashboardService(sessionModel, workItemModel, llmLogModel, agentModel);
  }

  it('合并任务数与 token、按本月任务数降序，并汇总 totals', async () => {
    const sessionCalls: any[] = [];
    const workItemCalls: any[] = [];

    const sessionModel = {
      countDocuments: async () => 1, // active 会话
      distinct: async () => ['task-covered'],
      aggregate: async (pipeline: any[]) => {
        sessionCalls.push(pipeline);
        return [
          { _id: 'bot-a', today: 1, week: 2, month: 5 },
          { _id: 'bot-b', today: 0, week: 1, month: 10 },
        ];
      },
    };
    const workItemModel = {
      countDocuments: async () => 2, // in-progress 任务
      aggregate: async (pipeline: any[]) => {
        workItemCalls.push(pipeline);
        return [{ _id: 'bot-c', today: 1, week: 1, month: 1 }];
      },
    };
    const llmLogCalls: any[] = [];
    const llmLogModel = {
      aggregate: async (pipeline: any[]) => {
        llmLogCalls.push(pipeline);
        const stage = pipeline[0];
        const match = stage?.$match;
        if (match?.botName) {
          // 名字回退查询
          return [];
        }
        if (match?.timestamp) {
          // token 聚合
          return [
            { _id: 'bot-a', todayTokens: 100, weekTokens: 200, monthTokens: 500 },
            { _id: 'bot-b', todayTokens: 0, weekTokens: 50, monthTokens: 900 },
          ];
        }
        return [];
      },
    };
    const agentModel = {
      find: () => ({
        select: () => ({
          lean: () => ({
            exec: async () => [
              { id: 'bot-a', name: 'Coder-A' },
              { id: 'bot-b', name: 'Coder-B' },
            ],
          }),
        }),
      }),
    };

    const service = buildService({ sessionModel, workItemModel, llmLogModel, agentModel });
    const result = await service.getOverview(new Date('2026-11-27T10:00:00.000Z'));

    expect(result.counts.runningTasks).toBe(3); // 1 active 会话 + 2 in-progress

    // byBot 按本月任务数降序：bot-b(10) > bot-a(5) > bot-c(1)
    expect(result.byBot.map((b) => b.botId)).toEqual(['bot-b', 'bot-a', 'bot-c']);
    expect(result.byBot[0].botName).toBe('Coder-B');
    expect(result.byBot[0].month).toEqual({ tasks: 10, tokens: 900 });
    expect(result.byBot[1].month).toEqual({ tasks: 5, tokens: 500 });

    // totals = 各 bot 求和
    expect(result.totals.month).toEqual({ tasks: 16, tokens: 1400 });
    expect(result.totals.today).toEqual({ tasks: 2, tokens: 100 });
    expect(result.totals.week).toEqual({ tasks: 4, tokens: 250 });

    // work_items 兜底 $match 应带上 connector_session 已覆盖的 taskId（去重）
    const itemMatch = workItemCalls[0][0].$match;
    expect(itemMatch.id.$nin).toContain('task-covered');
    expect(itemMatch.status.$in).toContain('done');
  });

  it('无数据时返回空 byBot 与零 totals', async () => {
    const service = buildService();
    const result = await service.getOverview(new Date('2026-11-27T10:00:00.000Z'));
    expect(result.counts.runningTasks).toBe(0);
    expect(result.byBot).toEqual([]);
    expect(result.totals.month).toEqual({ tasks: 0, tokens: 0 });
  });
});
