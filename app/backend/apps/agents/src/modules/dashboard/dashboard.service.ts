import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ConnectorSession, ConnectorSessionDocument } from '../../schemas/connector-session.schema';
import { WorkItem, WorkItemDocument } from '../../schemas/work-item.schema';
import { LlmLog, LlmLogDocument } from '../../schemas/llm-log.schema';
import { Agent, AgentDocument } from '../../schemas/agent.schema';

/** Asia/Shanghai fixed offset（UTC+8，无夏令时）。 */
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

type PeriodKey = 'today' | 'week' | 'month';

interface PeriodMetrics {
  tasks: number;
  tokens: number;
}

interface BotRow {
  botId: string;
  botName: string;
  today: PeriodMetrics;
  week: PeriodMetrics;
  month: PeriodMetrics;
}

export interface DashboardOverview {
  counts: { runningTasks: number };
  totals: { today: PeriodMetrics; week: PeriodMetrics; month: PeriodMetrics };
  byBot: BotRow[];
}

type CountMap = Map<string, { today: number; week: number; month: number }>;

const EXECUTED_WORK_ITEM_STATUSES = ['in-progress', 'bot-completed', 'awaiting-review', 'done'];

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
    @InjectModel(ConnectorSession.name)
    private readonly connectorSessionModel: Model<ConnectorSessionDocument>,
    @InjectModel(WorkItem.name)
    private readonly workItemModel: Model<WorkItemDocument>,
    @InjectModel(LlmLog.name)
    private readonly llmLogModel: Model<LlmLogDocument>,
    @InjectModel(Agent.name)
    private readonly agentModel: Model<AgentDocument>,
  ) {}

  async getOverview(now = new Date()): Promise<DashboardOverview> {
    const todayStart = startOfDayShanghai(now);
    const weekStart = startOfWeekShanghai(now);
    const monthStart = startOfMonthShanghai(now);

    const [runningTasks, taskCounts, tokenCounts] = await Promise.all([
      this.countRunningTasks(),
      this.aggregateTaskCounts(monthStart, weekStart, todayStart),
      this.aggregateTokens(monthStart, weekStart, todayStart),
    ]);

    const nameMap = await this.resolveBotNames(taskCounts, tokenCounts);
    const byBot = this.mergeBotRows(taskCounts, tokenCounts, nameMap);

    return {
      counts: { runningTasks },
      totals: this.summarizeTotals(byBot),
      byBot,
    };
  }

  private async countRunningTasks(): Promise<number> {
    const [inProgressItems, activeSessions] = await Promise.all([
      this.workItemModel.countDocuments({ status: 'in-progress' }),
      this.connectorSessionModel.countDocuments({ status: 'active' }),
    ]);
    return Number(inProgressItems || 0) + Number(activeSessions || 0);
  }

  private async aggregateTaskCounts(monthStart: Date, weekStart: Date, todayStart: Date): Promise<CountMap> {
    const map: CountMap = new Map();

    // 主口径：connector_sessions，每条 = Rock 一次执行会话。
    const sessionRows = await this.connectorSessionModel.aggregate([
      { $match: { createdAt: { $gte: monthStart } } },
      {
        $group: {
          _id: '$agentId',
          today: { $sum: { $cond: [{ $gte: ['$createdAt', todayStart] }, 1, 0] } },
          week: { $sum: { $cond: [{ $gte: ['$createdAt', weekStart] }, 1, 0] } },
          month: { $sum: 1 },
        },
      },
    ]);
    for (const row of sessionRows) {
      const botId = String(row._id || '');
      if (!botId) continue;
      map.set(botId, {
        today: Number(row.today || 0),
        week: Number(row.week || 0),
        month: Number(row.month || 0),
      });
    }

    // 兜底：已进入执行态但没有任何 connector_session 的 work_item。
    const coveredTaskIds = await this.connectorSessionModel.distinct('taskId', {
      taskId: { $exists: true, $type: 'string', $ne: '' },
    });
    const itemRows = await this.workItemModel.aggregate([
      {
        $match: {
          type: 'task',
          executorId: { $exists: true, $type: 'string', $ne: '' },
          status: { $in: EXECUTED_WORK_ITEM_STATUSES },
          id: { $nin: (coveredTaskIds || []).filter(Boolean) },
          updatedAt: { $gte: monthStart },
        },
      },
      {
        $group: {
          _id: '$executorId',
          today: { $sum: { $cond: [{ $gte: ['$updatedAt', todayStart] }, 1, 0] } },
          week: { $sum: { $cond: [{ $gte: ['$updatedAt', weekStart] }, 1, 0] } },
          month: { $sum: 1 },
        },
      },
    ]);
    for (const row of itemRows) {
      const botId = String(row._id || '');
      if (!botId) continue;
      const existing = map.get(botId) || ZERO();
      existing.today += Number(row.today || 0);
      existing.week += Number(row.week || 0);
      existing.month += Number(row.month || 0);
      map.set(botId, existing);
    }

    return map;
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

  private summarizeTotals(byBot: BotRow[]): DashboardOverview['totals'] {
    const totals: DashboardOverview['totals'] = {
      today: { tasks: 0, tokens: 0 },
      week: { tasks: 0, tokens: 0 },
      month: { tasks: 0, tokens: 0 },
    };
    for (const bot of byBot) {
      (['today', 'week', 'month'] as PeriodKey[]).forEach((key) => {
        totals[key].tasks += bot[key].tasks;
        totals[key].tokens += bot[key].tokens;
      });
    }
    return totals;
  }
}
