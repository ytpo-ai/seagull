import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';
import { Skill, SkillDocument } from '../../schemas/agent-skill.schema';

export interface SynthesizeCandidateInput {
  name: string;
  description: string;
  content?: string;
  category?: string;
  tags?: string[];
  /** 提炼来源 run（provenance 可溯源） */
  refRunIds?: string[];
  /** 提炼发起人（HR/高管） */
  synthesizedBy?: string;
}

/**
 * Skill 总结（D-025）：HR 周期扫描成功执行轨迹 → 提炼 candidate skill。
 * 本服务承载「生成 candidate 草案」的落地入口；「轨迹聚类」由 HR 分析侧完成后再调用本服务落库。
 */
@Injectable()
export class SkillSynthesisService {
  constructor(
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
  ) {}

  async synthesizeCandidate(input: SynthesizeCandidateInput): Promise<SkillDocument> {
    const name = String(input.name || '').trim();
    const description = String(input.description || '').trim();
    if (!name || !description) {
      throw new BadRequestException('Skill name and description are required');
    }
    const slug = this.normalizeSlug(name);
    const content = typeof input.content === 'string' ? input.content.trim() : '';
    const contentHash = content ? createHash('sha256').update(content).digest('hex') : undefined;

    return this.skillModel.create({
      id: uuidv4(),
      name,
      slug,
      description,
      category: String(input.category || 'general').trim() || 'general',
      tags: this.uniqueStrings(input.tags || []),
      sourceType: 'manual',
      provider: 'system',
      version: '1.0.0',
      status: 'candidate',
      confidenceScore: 50,
      discoveredBy: String(input.synthesizedBy || 'hr-bot').trim() || 'hr-bot',
      metadata: {},
      content: content || undefined,
      contentType: 'text/markdown',
      contentHash,
      contentSize: content ? Buffer.byteLength(content, 'utf8') : 0,
      contentUpdatedAt: content ? new Date() : undefined,
      provenance: {
        source: 'hr-synthesis',
        refRunIds: this.uniqueStrings(input.refRunIds || []),
      },
      lastVerifiedAt: new Date(),
    });
  }

  private normalizeSlug(value: string): string {
    const normalized = value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    if (!normalized) {
      throw new BadRequestException('Invalid skill slug');
    }
    return normalized;
  }

  private uniqueStrings(items: string[]): string[] {
    const normalized = items.map((item) => String(item || '').trim()).filter(Boolean);
    return Array.from(new Set(normalized));
  }
}
