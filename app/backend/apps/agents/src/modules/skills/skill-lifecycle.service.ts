import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Skill, SkillDocument } from '../../schemas/agent-skill.schema';
import { OperationLog, OperationLogDocument } from '../../../../../src/shared/schemas/operation-log.schema';

export interface SkillLifecycleOperator {
  employeeId?: string;
  assistantAgentId?: string;
}

/**
 * Skill 生命周期（D-025）：candidate → 审核 → active → deprecated。
 * 旧发布态（experimental/disabled）由 migrateLegacyStatuses 一次性迁移。
 * 权限（人类员工均可；agent bot 仅 HR 总监经 skill 工具）由调用方/工具层 gate，
 * 本服务仅负责状态流转 + 系统操作日志审计。
 */
@Injectable()
export class SkillLifecycleService {
  private readonly logger = new Logger(SkillLifecycleService.name);

  constructor(
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    @InjectModel(OperationLog.name) private readonly operationLogModel: Model<OperationLogDocument>,
  ) {}

  /** 审核通过：candidate → active */
  async promote(id: string, operator?: SkillLifecycleOperator): Promise<SkillDocument> {
    const updated = await this.skillModel
      .findOneAndUpdate({ id, status: 'candidate' }, { $set: { status: 'active' } }, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`Candidate skill not found: ${id}`);
    }
    await this.writeAudit(id, 'skill.promote', 'candidate', 'active', operator);
    return updated;
  }

  /** 审核驳回：candidate → deprecated（保留记录，不参与新绑定推荐） */
  async reject(id: string, operator?: SkillLifecycleOperator): Promise<SkillDocument> {
    const updated = await this.skillModel
      .findOneAndUpdate({ id, status: 'candidate' }, { $set: { status: 'deprecated' } }, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`Candidate skill not found: ${id}`);
    }
    await this.writeAudit(id, 'skill.reject', 'candidate', 'deprecated', operator);
    return updated;
  }

  /** 失效：active → deprecated */
  async deprecate(id: string, operator?: SkillLifecycleOperator): Promise<SkillDocument> {
    const updated = await this.skillModel
      .findOneAndUpdate({ id, status: 'active' }, { $set: { status: 'deprecated' } }, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`Active skill not found: ${id}`);
    }
    await this.writeAudit(id, 'skill.deprecate', 'active', 'deprecated', operator);
    return updated;
  }

  /** 一次性迁移存量旧发布态：experimental → candidate、disabled → deprecated */
  async migrateLegacyStatuses(): Promise<{ candidate: number; deprecated: number }> {
    const [candidateResult, deprecatedResult] = await Promise.all([
      this.skillModel.updateMany({ status: 'experimental' }, { $set: { status: 'candidate' } }).exec(),
      this.skillModel.updateMany({ status: 'disabled' }, { $set: { status: 'deprecated' } }).exec(),
    ]);
    return {
      candidate: candidateResult.modifiedCount || 0,
      deprecated: deprecatedResult.modifiedCount || 0,
    };
  }

  private async writeAudit(
    skillId: string,
    action: string,
    from: string,
    to: string,
    operator?: SkillLifecycleOperator,
  ): Promise<void> {
    try {
      await this.operationLogModel.create({
        humanEmployeeId: operator?.employeeId?.trim() || 'system',
        assistantAgentId: operator?.assistantAgentId?.trim() || undefined,
        action,
        resource: `skill:${skillId}`,
        httpMethod: 'POST',
        statusCode: 200,
        success: true,
        payload: { skillId, action, from, to },
        sourceService: 'skill-lifecycle',
        timestamp: new Date(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed writing skill lifecycle audit: ${message}`);
    }
  }
}
