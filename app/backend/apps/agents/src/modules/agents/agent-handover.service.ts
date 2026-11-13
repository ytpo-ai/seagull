import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, isValidObjectId } from 'mongoose';
import { randomUUID } from 'crypto';
import { Agent, AgentDocument } from '@agent/schemas/agent.schema';
import { AgentMemory, AgentMemoryDocument } from '@agent/schemas/agent-memory.schema';
import {
  AgentHandover,
  AgentHandoverDocument,
  AgentHandoverReason,
} from '@agent/schemas/agent-handover.schema';

export interface HandoverInput {
  fromAgentId: string;
  toAgentId: string;
  reason: AgentHandoverReason;
  triggeredBy: string;
}

/**
 * 岗位交接领域服务（AGENT_HANDOVER.MD §3 / D-006 / D-026）。
 * 流程：人在 UI 发起 → 校验 → 继承（记忆引用 + 评价元数据，不搬 Mem0 内容）→
 * 冻结（原 agent 记忆 active→superseded 只读）→ 归档（原 agent superseded + isActive=false）→ 生成 AgentHandover 记录。
 * 在跑任务不自动强转（A3）：只冻结「记忆 + 新任务」，在跑任务继续或由人在 UI 显式转移（work-queue handoff）。
 */
@Injectable()
export class AgentHandoverService {
  private readonly logger = new Logger(AgentHandoverService.name);

  constructor(
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    @InjectModel(AgentMemory.name) private readonly agentMemoryModel: Model<AgentMemoryDocument>,
    @InjectModel(AgentHandover.name) private readonly handoverModel: Model<AgentHandoverDocument>,
  ) {}

  async handover(input: HandoverInput): Promise<AgentHandoverDocument> {
    const fromAgentId = String(input.fromAgentId || '').trim();
    const toAgentId = String(input.toAgentId || '').trim();
    const triggeredBy = String(input.triggeredBy || '').trim();

    if (!fromAgentId || !toAgentId) {
      throw new BadRequestException('fromAgentId and toAgentId are required');
    }
    if (fromAgentId === toAgentId) {
      throw new BadRequestException('fromAgentId and toAgentId must differ');
    }
    if (!triggeredBy) {
      throw new BadRequestException('triggeredBy is required');
    }

    const from = await this.findAgent(fromAgentId);
    if (!from) {
      throw new NotFoundException(`From agent not found: ${fromAgentId}`);
    }
    const to = await this.findAgent(toAgentId);
    if (!to) {
      throw new NotFoundException(`To agent not found: ${toAgentId}`);
    }

    if (from.lifecycleStatus && from.lifecycleStatus !== 'active') {
      throw new ConflictException(`From agent is not active (${from.lifecycleStatus})`);
    }
    if (to.lifecycleStatus && to.lifecycleStatus !== 'active') {
      throw new ConflictException(`To agent is not active (${to.lifecycleStatus})`);
    }

    // 继承：from 的 active 记忆引用 + 评价元数据（D-026：不搬 Mem0 内容）
    const activeMemories = await this.agentMemoryModel
      .find({ agentId: fromAgentId, status: 'active' })
      .lean()
      .exec();
    const memoryRefs = activeMemories
      .map((memory) => memory.memoryRefId)
      .filter((value): value is string => Boolean(value));
    const evaluations = activeMemories.map((memory) => memory.id);

    if (!memoryRefs.length && !evaluations.length) {
      throw new BadRequestException('From agent has no inheritable active memories');
    }

    // 冻结：from 的记忆 active → superseded（只读，D-026）
    await this.agentMemoryModel
      .updateMany({ agentId: fromAgentId, status: 'active' }, { $set: { status: 'superseded' } })
      .exec();

    // 归档：from agent → superseded + isActive=false（不再接收新任务/新记忆，A3）
    await this.agentModel
      .updateOne(
        this.buildAgentLookupQuery(fromAgentId),
        { $set: { lifecycleStatus: 'superseded', isActive: false } },
      )
      .exec();

    // 生成交接记录（继承的 skill 绑定只记录，不自动绑定到新 agent——新角色自有 skill）
    const record = await this.handoverModel.create({
      id: randomUUID(),
      fromAgentId,
      toAgentId,
      reason: input.reason,
      triggeredBy,
      inherited: {
        memoryRefs,
        evaluations,
        skills: Array.isArray(from.skills) ? from.skills : [],
      },
      status: 'completed',
      completedAt: new Date(),
    });

    this.logger.log(
      `Handover completed: ${fromAgentId} -> ${toAgentId} (${input.reason}), inherited ${memoryRefs.length} memory refs`,
    );
    return record;
  }

  /** 交接历史：该 agent 作为 from 或 to 的记录（按时间倒序） */
  async listForAgent(agentId: string): Promise<AgentHandoverDocument[]> {
    return this.handoverModel
      .find({ $or: [{ fromAgentId: agentId }, { toAgentId: agentId }] })
      .sort({ createdAt: -1 })
      .exec();
  }

  /**
   * 召回继承合并用：解析 agent 的继承来源（已完成交接的 fromAgentId 去重列表）。
   * 记忆检索 = 自己引用 + 继承引用（AGENT_HANDOVER.MD §3）。
   */
  async resolveInheritedSourceAgentIds(agentId: string): Promise<string[]> {
    const handovers = await this.handoverModel
      .find({ toAgentId: agentId, status: 'completed' })
      .lean()
      .exec();
    return [...new Set(handovers.map((handover) => handover.fromAgentId).filter(Boolean))];
  }

  // ---- private helpers ----

  private async findAgent(agentIdentifier: string): Promise<AgentDocument | null> {
    return this.agentModel.findOne(this.buildAgentLookupQuery(agentIdentifier)).exec();
  }

  private buildAgentLookupQuery(agentIdentifier: string): Record<string, unknown> {
    const normalizedIdentifier = String(agentIdentifier || '').trim();
    if (!normalizedIdentifier) {
      return { id: '__missing_agent_identifier__' };
    }
    if (isValidObjectId(normalizedIdentifier)) {
      return { $or: [{ _id: normalizedIdentifier }, { id: normalizedIdentifier }] };
    }
    return { id: normalizedIdentifier };
  }
}
