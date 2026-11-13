import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Skill, SkillDocument } from '../../schemas/agent-skill.schema';

/**
 * Skill 生命周期（D-025）：candidate → 审核 → active → deprecated。
 * 旧发布态（experimental/disabled）由 migrateLegacyStatuses 一次性迁移。
 */
@Injectable()
export class SkillLifecycleService {
  constructor(
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
  ) {}

  /** 审核通过：candidate → active（调用方负责 HR/高管权限校验） */
  async promote(id: string): Promise<SkillDocument> {
    const updated = await this.skillModel
      .findOneAndUpdate({ id, status: 'candidate' }, { $set: { status: 'active' } }, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`Candidate skill not found: ${id}`);
    }
    return updated;
  }

  /** 审核驳回：candidate → deprecated（保留记录，不参与新绑定推荐） */
  async reject(id: string): Promise<SkillDocument> {
    const updated = await this.skillModel
      .findOneAndUpdate({ id, status: 'candidate' }, { $set: { status: 'deprecated' } }, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`Candidate skill not found: ${id}`);
    }
    return updated;
  }

  /** 失效：active → deprecated */
  async deprecate(id: string): Promise<SkillDocument> {
    const updated = await this.skillModel
      .findOneAndUpdate({ id, status: 'active' }, { $set: { status: 'deprecated' } }, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`Active skill not found: ${id}`);
    }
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
}
