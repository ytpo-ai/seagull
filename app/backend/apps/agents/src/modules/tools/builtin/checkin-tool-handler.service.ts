import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { BotCheckin, BotCheckinDocument } from '../../../schemas/bot-checkin.schema';
import { Agent, AgentDocument } from '../../../schemas/agent.schema';

/**
 * 打卡工具处理器（REQ-0195）：
 * 由执行 Onboarding 打卡任务的 bot 调用，写一条打卡记录（bot 名 + 执行器 + 打卡时间）。
 */
@Injectable()
export class CheckinToolHandler {
  private readonly logger = new Logger(CheckinToolHandler.name);

  constructor(
    @InjectModel(BotCheckin.name) private readonly checkinModel: Model<BotCheckinDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
  ) {}

  async checkin(parameters: any, agentId?: string): Promise<Record<string, unknown>> {
    const executor = String(parameters?.executor || '').trim();
    const note = String(parameters?.note || '').trim();
    const resolvedAgentId = String(agentId || '').trim();
    const botName = await this.resolveBotName(resolvedAgentId);

    const doc = await this.checkinModel.create({
      id: uuidv4(),
      agentId: resolvedAgentId || 'unknown',
      botName,
      executor,
      note,
      checkedInAt: new Date(),
    });

    this.logger.log(`[checkin] agentId=${resolvedAgentId || 'unknown'} executor=${executor || '(none)'}`);
    return {
      id: String(doc.id),
      agentId: doc.agentId,
      botName: doc.botName,
      executor: doc.executor,
      note: doc.note,
      checkedInAt: doc.checkedInAt,
    };
  }

  private async resolveBotName(agentId: string): Promise<string> {
    if (!agentId) return 'unknown';
    const query = Types.ObjectId.isValid(agentId)
      ? { $or: [{ id: agentId }, { _id: agentId }] }
      : { id: agentId };
    const agent = await this.agentModel.findOne(query).select({ name: 1 }).lean().exec();
    const name = String((agent as { name?: unknown } | null)?.name || '').trim();
    return name || agentId;
  }
}
