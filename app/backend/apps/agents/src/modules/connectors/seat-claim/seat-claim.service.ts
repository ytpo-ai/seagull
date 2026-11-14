import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SeatClaim, SeatClaimDocument } from '../../../schemas/seat-claim.schema';

export interface SeatClaimInfo {
  agentBotId: string;
  employeeId: string;
  claimedAt: string;
}

/**
 * 认领模型领域服务（D-033）：
 * - 排他性：agentBotId 唯一，重复认领冲突仲裁（唯一索引 + 显式冲突检测）。
 * - 长期绑定：认领持久化，员工离线不自动释放；换人走显式 release/handoff。
 * - 认领校验：assertClaimedBy 供事件/LLM 链路强制「只有认领者能以该 bot 身份上报」。
 */
@Injectable()
export class SeatClaimService {
  private readonly logger = new Logger(SeatClaimService.name);

  constructor(
    @InjectModel(SeatClaim.name) private readonly seatClaimModel: Model<SeatClaimDocument>,
  ) {}

  /** 认领（排他）：同一员工重复认领幂等；不同员工认领已被占的 bot 抛冲突。 */
  async claim(agentBotId: string, employeeId: string): Promise<SeatClaimInfo> {
    const existing = await this.seatClaimModel.findOne({ agentBotId }).exec();
    if (existing) {
      if (existing.employeeId === employeeId) {
        return this.toInfo(existing);
      }
      throw new ConflictException(
        `Seat already claimed by employee '${existing.employeeId}' for bot '${agentBotId}'`,
      );
    }

    try {
      const doc = await this.seatClaimModel.create({
        agentBotId,
        employeeId,
        claimedAt: new Date().toISOString(),
      });
      this.logger.log(`Seat claimed: bot=${agentBotId} employee=${employeeId}`);
      return this.toInfo(doc);
    } catch (error) {
      if (this.isDuplicateKey(error)) {
        // 并发认领竞争：唯一索引兜底，回读后按排他仲裁。
        const winner = await this.seatClaimModel.findOne({ agentBotId }).exec();
        if (winner?.employeeId === employeeId) {
          return this.toInfo(winner);
        }
        throw new ConflictException(
          `Seat already claimed by employee '${winner?.employeeId ?? 'unknown'}' for bot '${agentBotId}'`,
        );
      }
      throw error;
    }
  }

  /** 释放认领（仅认领员工可释放）。 */
  async release(agentBotId: string, employeeId: string): Promise<void> {
    const existing = await this.seatClaimModel.findOne({ agentBotId }).exec();
    if (!existing) {
      return;
    }
    if (existing.employeeId !== employeeId) {
      throw new ForbiddenException(
        `Seat '${agentBotId}' is claimed by '${existing.employeeId}', not '${employeeId}'`,
      );
    }
    await existing.deleteOne();
    this.logger.log(`Seat released: bot=${agentBotId} employee=${employeeId}`);
  }

  /** 显式交接（换人）：from 认领员工 → to 新员工，原子条件更新防并发。 */
  async handoff(agentBotId: string, fromEmployeeId: string, toEmployeeId: string): Promise<SeatClaimInfo> {
    const updated = await this.seatClaimModel
      .findOneAndUpdate(
        { agentBotId, employeeId: fromEmployeeId },
        { $set: { employeeId: toEmployeeId, claimedAt: new Date().toISOString() } },
        { new: true },
      )
      .exec();

    if (!updated) {
      const existing = await this.seatClaimModel.findOne({ agentBotId }).exec();
      if (!existing) {
        throw new NotFoundException(`Seat not found: ${agentBotId}`);
      }
      throw new ConflictException(
        `Seat '${agentBotId}' is claimed by '${existing.employeeId}', not '${fromEmployeeId}'`,
      );
    }

    this.logger.log(
      `Seat handed off: bot=${agentBotId} from=${fromEmployeeId} to=${toEmployeeId}`,
    );
    return this.toInfo(updated);
  }

  /** 员工认领的 bot 列表（下发认领关系给 Rock 用）。 */
  async listByEmployee(employeeId: string): Promise<SeatClaimInfo[]> {
    const docs = await this.seatClaimModel.find({ employeeId }).sort({ claimedAt: 1 }).lean().exec();
    return docs.map((doc) => this.toInfo(doc));
  }

  /** 全部认领关系（UI 渲染占用状态用）。 */
  async listAll(): Promise<SeatClaimInfo[]> {
    const docs = await this.seatClaimModel.find().sort({ claimedAt: 1 }).lean().exec();
    return docs.map((doc) => this.toInfo(doc));
  }

  /** 按 bot 查认领关系（任务路由用）。 */
  async findByBot(agentBotId: string): Promise<SeatClaimInfo | null> {
    const doc = await this.seatClaimModel.findOne({ agentBotId }).lean().exec();
    return doc ? this.toInfo(doc) : null;
  }

  /** 任务路由：owner=agentBotId → 认领员工 employeeId。 */
  async resolveEmployeeByBot(agentBotId: string): Promise<string | null> {
    const claim = await this.findByBot(agentBotId);
    return claim?.employeeId ?? null;
  }

  /** 认领校验（REQ-003）：该 agent bot 确由该员工认领，否则 403。 */
  async assertClaimedBy(agentBotId: string, employeeId: string): Promise<void> {
    if (!employeeId) {
      throw new ForbiddenException(`Missing claiming employee for bot '${agentBotId}'`);
    }
    const claim = await this.findByBot(agentBotId);
    if (!claim) {
      throw new ForbiddenException(`Bot '${agentBotId}' is not claimed`);
    }
    if (claim.employeeId !== employeeId) {
      throw new ForbiddenException(
        `Bot '${agentBotId}' is claimed by '${claim.employeeId}', not '${employeeId}'`,
      );
    }
  }

  // ---- helpers ----

  private toInfo(doc: SeatClaimDocument | (SeatClaim & { _id?: unknown })): SeatClaimInfo {
    return {
      agentBotId: doc.agentBotId,
      employeeId: doc.employeeId,
      claimedAt: doc.claimedAt,
    };
  }

  private isDuplicateKey(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: number }).code === 11000
    );
  }
}
