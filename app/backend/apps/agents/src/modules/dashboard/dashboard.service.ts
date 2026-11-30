import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { WorkItem, WorkItemDocument } from '../../schemas/work-item.schema';
import { LlmLog, LlmLogDocument } from '../../schemas/llm-log.schema';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { BotCheckin, BotCheckinDocument } from '../../schemas/bot-checkin.schema';

/** Asia/Shanghai fixed offset（UTC+8，无夏令时）。 */
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

type PeriodKey = 'today' | 'week' | 'month';

interface PeriodMetrics {
  tasks: number;
  tokens: number;
}

interface PeriodTotals extends PeriodMetrics {
  /** 已验收通过的任务数（status=done 且 resolution=accepted）。 */
  accepted: number;
  /** 分配给成员的任务数（executorId 非空且非 cancelled）。 */
  assigned: number;
}

interface BotRow {
  botId: string;
  botName: string;
  today: PeriodMetrics;
  week: PeriodMetrics;
  month: PeriodMetrics;
}

export interface DashboardOverview {
  counts: { executing: number; pendingReview: number };
  totals: { today: PeriodTotals; week: PeriodTotals; month: PeriodTotals };
  byBot: BotRow[];
}

/** Bot 打卡看板条目（概览页）。 */
export interface DashboardCheckin {
  id: string;
  botName: string;
  executor: string;
  checkedInAt: Date | null;
}

type CountMap = Map<string, { today: number; week: number; month: number }>;

interface TaskCounts {
  /** 执行中及后续状态（in-progress / bot-completed / awaiting-review / done）的任务数，用于排行。 */
  started: CountMap;
  accepted: CountMap;
  assigned: CountMap;
}

/** 「执行中 + 后续状态」集合：排除 pending（任务池 / 分配未处理）与 cancelled。 */
const STARTED_WORK_ITEM_STATUSES = ['in-progress', 'bot-completed', 'awaiting-review', 'done'];

/**
 * 将某个时刻归一化到「Asia/Shanghai 当日 00:00」的 UTC 时刻。
 * 技巧：先加 +8h 得到上海墙上时间，truncate 到 UTC 零点，再减回 +8h。
 */
export function startOfDayShanghai(now: Date): Date {
  const shifted = new Date(now.getTime() + SHANGHAI_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - SHANGHAI_OFFSET_MS);
}

/** 「Asia/Shanghai 本周一 00:00」的 UTC 时刻。 */
export function startOfWeekShanghai(now: Date): Date {
  const shifted = new Date(now.getTime() + SHANGHAI_OFFSET_MS);
  const day = shifted.getUTCDay(); // 0=Sun .. 6=Sat
  const diffFromMonday = (day + 6) % 7;
  const monday = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() - diffFromMonday));
  return new Date(monday.getTime() - SHANGHAI_OFFSET_MS);
}

/** 「Asia/Shanghai 本月 1 日 00:00」的 UTC 时刻。 */
export function startOfMonthShanghai(now: Date): Date {
  const shifted = new Date(now.getTime() + SHANGHAI_OFFSET_MS);
  const first = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1));
  return new Date(first.getTime() - SHANGHAI_OFFSET_MS);
}

const ZERO = (): { today: number; week: number; month: number } => ({ today: 0, week: 0, month: 0 });

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(WorkItem.name)
    private readonly workItemModel: Model<WorkItemDocument>,
    @InjectModel(LlmLog.name)
    private readonly llmLogModel: Model<LlmLogDocument>,
    @InjectModel(Agent.name)
    private readonly agentModel: Model<AgentDocument>,
    @InjectModel(BotCheckin.name)
    private readonly checkinModel: Model<BotCheckinDocument>,
  ) {}

  async getOverview(now = new Date()): Promise<DashboardOverview> {
    const todayStart = startOfDayShanghai(now);
    const weekStart = startOfWeekShanghai(now);
    const monthStart = startOfMonthShanghai(now);

    const [activeTasks, taskCounts, tokenCounts] = await Promise.all([
      this.countActiveTasks(),
      this.aggregateTaskCounts(monthStart, weekStart, todayStart),
      this.aggregateTokens(monthStart, weekStart, todayStart),
    ]);

    const nameMap = await this.resolveBotNames(taskCounts.started, tokenCounts);
    const byBot = this.mergeBotRows(taskCounts.started, tokenCounts, nameMap);

    return {
      counts: activeTasks,
      totals: this.summarizeTotals(byBot, taskCounts.accepted, taskCounts.assigned),
      byBot,
    };
  }

  /** 概览页「Bot 打卡看板」：按打卡时间倒序返回最近打卡记录。 */
  async getCheckins(limit = 50): Promise<DashboardCheckin[]> {
    const size = Math.min(200, Math.max(1, Number(limit) || 50));
    const rows = await this.checkinModel
      .find()
      .sort({ checkedInAt: -1 })
      .limit(size)
      .lean()
      .exec();
    return rows.map((row) => ({
      id: String((row as { id?: unknown }).id || ''),
      botName: String((row as { botName?: unknown }).botName || ''),
      executor: String((row as { executor?: unknown }).executor || ''),
      checkedInAt: (row as { checkedInAt?: Date | null }).checkedInAt || null,
    }));
  }

  private async countActiveTasks(): Promise<{ executing: number; pendingReview: number }> {
    const [executing, pendingReview] = await Promise.all([
      this.workItemModel.countDocuments({ type: 'task', status: 'in-progress' }),
      this.workItemModel.countDocuments({
        type: 'task',
        status: { $in: ['bot-completed', 'awaiting-review'] },
      }),
    ]);
    return {
      executing: Number(executing || 0),
      pendingReview: Number(pendingReview || 0),
    };
  }

  private async aggregateTaskCounts(monthStart: Date, weekStart: Date, todayStart: Date): Promise<TaskCounts> {
    const started: CountMap = new Map();
    const accepted: CountMap = new Map();
    const assigned: CountMap = new Map();

    const items = await this.workItemModel
      .find({
        type: 'task',
        executorId: { $exists: true, $type: 'string', $ne: '' },
        createdAt: { $gte: monthStart },
      })
      .select({ id: 1, executorId: 1, status: 1, resolution: 1, createdAt: 1 })
      .lean()
      .exec();

    for (const item of items) {
      const botId = String(item.executorId || '');
      if (!botId) continue;
      const createdMs = item.createdAt ? new Date(item.createdAt).getTime() : Number.NaN;
      if (Number.isNaN(createdMs)) continue;

      const isStarted = STARTED_WORK_ITEM_STATUSES.includes(String(item.status || ''));
      const isAccepted = item.status === 'done' && item.resolution === 'accepted';
      const isAssigned = item.status !== 'cancelled';

      if (isAssigned) this.bump(assigned, botId, createdMs, monthStart, weekStart, todayStart);
      if (isAccepted) this.bump(accepted, botId, createdMs, monthStart, weekStart, todayStart);
      if (isStarted) this.bump(started, botId, createdMs, monthStart, weekStart, todayStart);
    }

    return { started, accepted, assigned };
  }

  private bump(
    map: CountMap,
    botId: string,
    createdMs: number,
    monthStart: Date,
    weekStart: Date,
    todayStart: Date,
  ): void {
    const entry = map.get(botId) || ZERO();
    if (createdMs >= monthStart.getTime()) entry.month += 1;
    if (createdMs >= weekStart.getTime()) entry.week += 1;
    if (createdMs >= todayStart.getTime()) entry.today += 1;
    map.set(botId, entry);
  }

  private async aggregateTokens(monthStart: Date, weekStart: Date, todayStart: Date): Promise<CountMap> {
    const rows = await this.llmLogModel.aggregate([
      { $match: { timestamp: { $gte: monthStart } } },
      {
        $group: {
          _id: { $ifNull: ['$agentBotId', '$agentId'] },
          todayTokens: {
            $sum: { $cond: [{ $gte: ['$timestamp', todayStart] }, { $ifNull: ['$tokens.total', 0] }, 0] },
          },
          weekTokens: {
            $sum: { $cond: [{ $gte: ['$timestamp', weekStart] }, { $ifNull: ['$tokens.total', 0] }, 0] },
          },
          monthTokens: { $sum: { $ifNull: ['$tokens.total', 0] } },
        },
      },
    ]);

    const map: CountMap = new Map();
    for (const row of rows) {
      const botId = String(row._id || '');
      if (!botId) continue;
      map.set(botId, {
        today: Number(row.todayTokens || 0),
        week: Number(row.weekTokens || 0),
        month: Number(row.monthTokens || 0),
      });
    }
    return map;
  }

  private async resolveBotNames(taskCounts: CountMap, tokenCounts: CountMap): Promise<Map<string, string>> {
    const botIds = Array.from(new Set([...taskCounts.keys(), ...tokenCounts.keys()]));
    const nameMap = new Map<string, string>();

    if (botIds.length === 0) return nameMap;

    const objectIds = botIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
    const agents = await this.agentModel
      .find({
        $or: [{ id: { $in: botIds } }, { _id: { $in: objectIds } }],
      })
      .select({ id: 1, name: 1 })
      .lean()
      .exec();

    for (const agent of agents) {
      const displayName = String((agent as any).name || '');
      if (!displayName) continue;
      if ((agent as any).id) nameMap.set(String((agent as any).id), displayName);
      if ((agent as any)._id) nameMap.set(String((agent as any)._id), displayName);
    }

    // llm_logs 已冗余 botName，作为非 agent（如测试/部署 bot）的回退。
    const llmNames = await this.llmLogModel.aggregate([
      { $match: { botName: { $exists: true, $type: 'string', $ne: '' } } },
      { $group: { _id: { $ifNull: ['$agentBotId', '$agentId'] }, botName: { $first: '$botName' } } },
    ]);
    for (const row of llmNames) {
      const botId = String(row._id || '');
      const name = String(row.botName || '');
      if (botId && name && !nameMap.has(botId)) nameMap.set(botId, name);
    }

    return nameMap;
  }

  private mergeBotRows(taskCounts: CountMap, tokenCounts: CountMap, nameMap: Map<string, string>): BotRow[] {
    const botIds = Array.from(new Set([...taskCounts.keys(), ...tokenCounts.keys()]));
    const rows: BotRow[] = botIds.map((botId) => {
      const t = taskCounts.get(botId) || ZERO();
      const k = tokenCounts.get(botId) || ZERO();
      return {
        botId,
        botName: nameMap.get(botId) || botId,
        today: { tasks: t.today, tokens: k.today },
        week: { tasks: t.week, tokens: k.week },
        month: { tasks: t.month, tokens: k.month },
      };
    });

    // 仅保留本月内有实际执行（任务或 token）的 bot，过滤测试/部署 bot 与零值噪声。
    rows.sort((a, b) => (b.month.tasks - a.month.tasks) || (b.month.tokens - a.month.tokens));
    return rows.filter((row) => row.month.tasks > 0 || row.month.tokens > 0);
  }

  private summarizeTotals(
    byBot: BotRow[],
    accepted: CountMap,
    assigned: CountMap,
  ): DashboardOverview['totals'] {
    const totals: DashboardOverview['totals'] = {
      today: { tasks: 0, tokens: 0, accepted: 0, assigned: 0 },
      week: { tasks: 0, tokens: 0, accepted: 0, assigned: 0 },
      month: { tasks: 0, tokens: 0, accepted: 0, assigned: 0 },
    };
    for (const bot of byBot) {
      (['today', 'week', 'month'] as PeriodKey[]).forEach((key) => {
        totals[key].tasks += bot[key].tasks;
        totals[key].tokens += bot[key].tokens;
      });
    }
    (['today', 'week', 'month'] as PeriodKey[]).forEach((key) => {
      totals[key].accepted = this.sumMap(accepted)[key];
      totals[key].assigned = this.sumMap(assigned)[key];
    });
    return totals;
  }

  private sumMap(map: CountMap): { today: number; week: number; month: number } {
    const sum = { today: 0, week: 0, month: 0 };
    for (const value of map.values()) {
      sum.today += value.today;
      sum.week += value.week;
      sum.month += value.month;
    }
    return sum;
  }
}
