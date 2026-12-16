import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';
import * as path from 'path';
import { Agent, AgentDocument } from '@agent/schemas/agent.schema';
import {
  Skill,
  SkillDocument,
  SkillStatus,
} from '../../schemas/agent-skill.schema';
import { LoadedSkillDoc, SkillDocLoaderService, buildSkillSeedDoc, normalizeSkillSeedSlug } from './skill-doc-loader.service';
import { MemoEventBusService } from '../memos/memo-event-bus.service';
import { RedisService } from '@libs/infra';

interface CreateSkillInput {
  name: string;
  slug?: string;
  description: string;
  category?: string;
  tags?: string[];
  activationTags?: string[];
  projectId?: string;
  status?: SkillStatus;
  metadata?: Record<string, any>;
  content?: string;
  contentType?: string;
  builtinForAllBots?: boolean;
  deployToExecutor?: boolean;
  perBotIdentity?: boolean;
  promptTemplateRef?: {
    scene?: string;
    role?: string;
  };
}

interface SkillReadOptions {
  includeContent?: boolean;
  includeMetadata?: boolean;
}

interface AssignSkillInput {
  enabled?: boolean;
}

interface SkillListFilters {
  status?: SkillStatus;
  category?: string;
  projectId?: string;
  search?: string;
  sort?: 'updatedAt' | 'name' | 'category';
  order?: 'asc' | 'desc';
}

export interface SkillPagedResult {
  items: Skill[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface SkillDocSyncResult {
  scanned: number;
  inserted: number;
  updated: number;
  skipped: number;
  failed: number;
  /** 本次实际写入的 slug（inserted + updated）。 */
  synced: string[];
}

export interface SkillDocChange {
  slug: string;
  name: string;
  fileName: string;
  filePath: string;
  changeType: 'new' | 'updated';
  changedFields: string[];
}

export interface SkillDocChangeSet {
  scanned: number;
  unchanged: number;
  changes: SkillDocChange[];
}

/** seed 同步 update 路径不回写的系统属性字段（insert 时作为初始默认值写入）。 */
const SEED_SYSTEM_PROPERTY_KEYS = ['status', 'builtinForAllBots', 'deployToExecutor', 'perBotIdentity'] as const;

@Injectable()
export class SkillService {
  private readonly logger = new Logger(SkillService.name);
  private readonly skillIndexCacheTtlSeconds = Math.max(60, Number(process.env.SKILL_INDEX_CACHE_TTL_SECONDS || 1800));
  private readonly skillDetailCacheTtlSeconds = Math.max(60, Number(process.env.SKILL_DETAIL_CACHE_TTL_SECONDS || 900));
  private readonly skillContentCacheTtlSeconds = Math.max(60, Number(process.env.SKILL_CONTENT_CACHE_TTL_SECONDS || 900));

  constructor(
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    private readonly skillDocLoaderService: SkillDocLoaderService,
    private readonly memoEventBus: MemoEventBusService,
    private readonly redisService: RedisService,
  ) {}

  async createSkill(payload: CreateSkillInput): Promise<Skill> {
    if (!payload?.name?.trim()) {
      throw new BadRequestException('Skill name is required');
    }
    if (!payload?.description?.trim()) {
      throw new BadRequestException('Skill description is required');
    }

    const normalizedName = payload.name.trim();
    const slug = this.normalizeSlug(payload.slug || normalizedName);
    const normalizedContent = this.normalizeOptionalContent(payload.content);
    const contentHash = normalizedContent ? this.computeContentHash(normalizedContent) : undefined;
    const skill = await this.skillModel.create({
      id: uuidv4(),
      name: normalizedName,
      slug,
      description: payload.description.trim(),
      category: payload.category?.trim() || 'general',
      tags: this.uniqueStrings(payload.tags || []),
      activationTags: this.uniqueStrings(payload.activationTags || []),
      projectId: payload.projectId?.trim() || undefined,
      status: payload.status || 'active',
      metadata: payload.metadata || {},
      metadataUpdatedAt: new Date(),
      content: normalizedContent,
      contentType: payload.contentType?.trim() || 'text/markdown',
      contentHash,
      contentSize: normalizedContent ? Buffer.byteLength(normalizedContent, 'utf8') : 0,
      contentUpdatedAt: normalizedContent ? new Date() : undefined,
      builtinForAllBots: this.normalizeBooleanFlag(payload.builtinForAllBots),
      deployToExecutor: this.normalizeBooleanFlag(payload.deployToExecutor),
      perBotIdentity: this.normalizeBooleanFlag(payload.perBotIdentity),
      promptTemplateRef: this.normalizePromptTemplateRef(payload.promptTemplateRef),
    });

    await this.cacheSkillIndex(skill as unknown as Skill);
    await this.cacheSkillDetail(skill as unknown as Skill, false);
    if (normalizedContent && contentHash) {
      await this.cacheSkillContent(skill.id, contentHash, {
        content: normalizedContent,
        contentType: (skill as any).contentType || 'text/markdown',
        contentHash,
        contentUpdatedAt: (skill as any).contentUpdatedAt,
        contentSize: (skill as any).contentSize || Buffer.byteLength(normalizedContent, 'utf8'),
      });
    }
    if (payload.builtinForAllBots === true) {
      await this.applyBuiltinSkillToAllAgents(skill.id);
    }

    return skill;
  }

  async getAllSkills(filters?: SkillListFilters, options?: SkillReadOptions): Promise<Skill[]> {
    const query = this.buildSkillsQuery(filters);
    const projection = this.buildSkillProjection({
      includeContent: options?.includeContent,
      includeMetadata: options?.includeMetadata !== false,
    });
    return this.skillModel.find(query, projection).sort(this.buildSort(filters)).exec();
  }

  async getSkillsPaged(
    filters?: SkillListFilters & { page?: number; pageSize?: number },
    options?: SkillReadOptions,
  ): Promise<SkillPagedResult> {
    const query = this.buildSkillsQuery(filters);
    const page = Math.max(1, Number(filters?.page || 1));
    const pageSize = Math.max(1, Math.min(100, Number(filters?.pageSize || 10)));
    const skip = (page - 1) * pageSize;
    const projection = this.buildSkillProjection({
      includeContent: options?.includeContent,
      includeMetadata: options?.includeMetadata !== false,
    });

    const [items, total] = await Promise.all([
      this.skillModel.find(query, projection).sort(this.buildSort(filters)).skip(skip).limit(pageSize).exec(),
      this.skillModel.countDocuments(query).exec(),
    ]);

    return {
      items: items as unknown as Skill[],
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getSkillById(skillId: string, options?: SkillReadOptions): Promise<Skill> {
    const includeContent = options?.includeContent === true;
    if (!includeContent) {
      const cached = await this.loadSkillDetailFromCache(skillId);
      if (cached) return cached as Skill;
    }

    const projection = this.buildSkillProjection({
      includeContent,
      includeMetadata: options?.includeMetadata !== false,
    });
    const skill = await this.skillModel.findOne({ id: skillId }, projection).exec();
    if (!skill) throw new NotFoundException(`Skill not found: ${skillId}`);
    await this.cacheSkillIndex(skill as unknown as Skill);
    await this.cacheSkillDetail(skill as unknown as Skill, includeContent);
    return skill;
  }

  async getSkillContentById(skillId: string): Promise<{
    id: string;
    content: string;
    contentType: string;
    contentHash: string;
    contentSize: number;
    contentUpdatedAt?: Date;
  }> {
    const latestHash = await this.redisService.get(this.skillContentLatestKey(skillId));
    if (latestHash) {
      const cached = await this.redisService.get(this.skillContentCacheKey(skillId, latestHash));
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed?.contentHash && typeof parsed.content === 'string') {
            return {
              id: skillId,
              content: parsed.content,
              contentType: parsed.contentType || 'text/markdown',
              contentHash: parsed.contentHash,
              contentSize: Number(parsed.contentSize || 0),
              contentUpdatedAt: parsed.contentUpdatedAt ? new Date(parsed.contentUpdatedAt) : undefined,
            };
          }
        } catch {
          // ignore cache parse error and fallback to DB
        }
      }
    }

    const skill = await this.skillModel
      .findOne({ id: skillId }, { id: 1, content: 1, contentType: 1, contentHash: 1, contentSize: 1, contentUpdatedAt: 1 })
      .exec();
    if (!skill) throw new NotFoundException(`Skill not found: ${skillId}`);
    const content = this.normalizeOptionalContent((skill as any).content);
    if (!content) {
      throw new NotFoundException(`Skill content not found: ${skillId}`);
    }
    const contentHash = String((skill as any).contentHash || this.computeContentHash(content));
    const result = {
      id: skillId,
      content,
      contentType: String((skill as any).contentType || 'text/markdown'),
      contentHash,
      contentSize: Number((skill as any).contentSize || Buffer.byteLength(content, 'utf8')),
      contentUpdatedAt: (skill as any).contentUpdatedAt,
    };
    await this.cacheSkillContent(skillId, contentHash, result);
    return result;
  }

  async updateSkill(skillId: string, updates: Partial<CreateSkillInput>): Promise<Skill> {
    const existed = await this.getSkillById(skillId, { includeContent: true });
    const updatePayload: Record<string, any> = {
      ...updates,
      updatedAt: new Date(),
    };
    if (updates.name) {
      updatePayload.name = updates.name.trim();
    }
    if (updates.description) {
      updatePayload.description = updates.description.trim();
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'slug')) {
      updatePayload.slug = this.normalizeSlug((updates.slug || updatePayload.name || existed.name) as string);
    }
    if (updates.tags) {
      updatePayload.tags = this.uniqueStrings(updates.tags);
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'activationTags')) {
      const activationTags = this.uniqueStrings(Array.isArray(updates.activationTags) ? updates.activationTags : []);
      if (activationTags.length) {
        updatePayload.activationTags = activationTags;
      } else {
        delete updatePayload.activationTags;
        updatePayload.$unset = { ...(updatePayload.$unset || {}), activationTags: 1 };
      }
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'projectId')) {
      const nextProjectId = String(updates.projectId || '').trim();
      if (nextProjectId) {
        updatePayload.projectId = nextProjectId;
      } else {
        delete updatePayload.projectId;
        updatePayload.$unset = { ...(updatePayload.$unset || {}), projectId: 1 };
      }
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'metadata')) {
      updatePayload.metadata = updates.metadata || {};
      updatePayload.metadataUpdatedAt = new Date();
    }
    const existedBuiltinForAllBots = (existed as any).builtinForAllBots === true;
    const nextBuiltinForAllBots = Object.prototype.hasOwnProperty.call(updates, 'builtinForAllBots')
      ? this.normalizeBooleanFlag(updates.builtinForAllBots)
      : undefined;
    if (nextBuiltinForAllBots !== undefined) {
      updatePayload.builtinForAllBots = nextBuiltinForAllBots;
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'deployToExecutor')) {
      updatePayload.deployToExecutor = this.normalizeBooleanFlag(updates.deployToExecutor);
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'perBotIdentity')) {
      updatePayload.perBotIdentity = this.normalizeBooleanFlag(updates.perBotIdentity);
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'content')) {
      const normalizedContent = this.normalizeOptionalContent(updates.content);
      updatePayload.content = normalizedContent;
      updatePayload.contentType = updates.contentType?.trim() || (existed as any).contentType || 'text/markdown';
      updatePayload.contentHash = normalizedContent ? this.computeContentHash(normalizedContent) : undefined;
      updatePayload.contentSize = normalizedContent ? Buffer.byteLength(normalizedContent, 'utf8') : 0;
      updatePayload.contentUpdatedAt = new Date();
    } else if (Object.prototype.hasOwnProperty.call(updates, 'contentType') && updates.contentType?.trim()) {
      updatePayload.contentType = updates.contentType.trim();
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'promptTemplateRef')) {
      const normalizedPromptTemplateRef = this.normalizePromptTemplateRef((updates as any).promptTemplateRef);
      if (normalizedPromptTemplateRef) {
        updatePayload.promptTemplateRef = normalizedPromptTemplateRef;
      } else {
        delete updatePayload.promptTemplateRef;
        updatePayload.$unset = {
          ...(updatePayload.$unset || {}),
          promptTemplateRef: 1,
        };
      }
    }

    const skill = await this.skillModel.findOneAndUpdate({ id: skillId }, updatePayload, { new: true }).exec();
    if (!skill) {
      throw new NotFoundException(`Skill not found: ${skillId}`);
    }

    await this.invalidateSkillCaches(existed as unknown as Skill);
    await this.cacheSkillIndex(skill as unknown as Skill);
    await this.cacheSkillDetail(skill as unknown as Skill, false);
    const nextContent = this.normalizeOptionalContent((skill as any).content);
    const nextHash = String((skill as any).contentHash || '');
    if (nextContent && nextHash) {
      await this.cacheSkillContent(skill.id, nextHash, {
        content: nextContent,
        contentType: String((skill as any).contentType || 'text/markdown'),
        contentHash: nextHash,
        contentSize: Number((skill as any).contentSize || Buffer.byteLength(nextContent, 'utf8')),
        contentUpdatedAt: (skill as any).contentUpdatedAt,
      });
    }
    await this.invalidateEnabledSkillCacheBySkillIds([skillId]);
    if (nextBuiltinForAllBots === true && !existedBuiltinForAllBots) {
      await this.applyBuiltinSkillToAllAgents(skillId);
    }
    return skill;
  }

  async deleteSkill(skillId: string): Promise<boolean> {
    const existed = await this.skillModel.findOne({ id: skillId }).exec();
    if (!existed) return false;
    await this.invalidateEnabledSkillCacheBySkillIds([skillId]);
    await this.invalidateSkillCaches(existed as unknown as Skill);
    await this.skillModel.deleteOne({ id: skillId }).exec();
    await this.agentModel.updateMany({ skills: skillId }, { $pull: { skills: skillId } }).exec();
    return true;
  }

  async assignSkillToAgent(
    agentId: string,
    skillId: string,
    payload?: AssignSkillInput,
  ): Promise<{ agentId: string; skillId: string; enabled: boolean; skills: string[] }> {
    const agent = await this.findAgent(agentId);
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    await this.getSkillById(skillId);

    const enabled = payload?.enabled ?? true;
    const update = enabled
      ? { $addToSet: { skills: skillId } }
      : { $pull: { skills: skillId } };
    const updatedAgent = await this.agentModel
      .findOneAndUpdate({ _id: (agent as any)._id }, update, { new: true })
      .exec();

    this.memoEventBus.emit({
      name: 'agent.skill_changed',
      agentId,
      memoKinds: ['identity', 'custom'],
    });
    await this.invalidateEnabledSkillCacheByAgentIds([agentId]);
    return {
      agentId,
      skillId,
      enabled,
      skills: this.uniqueStrings((updatedAgent?.skills || []).map((item: any) => String(item || '').trim())),
    };
  }

  async getAgentSkills(agentId: string): Promise<Array<{ skillId: string; skill: Skill | null }>> {
    const agent = await this.findAgent(agentId);
    if (!agent) {
      throw new NotFoundException(`Agent not found: ${agentId}`);
    }
    const skillIds = this.uniqueStrings((agent.skills || []).map((item) => String(item || '').trim()));
    if (!skillIds.length) return [];

    const skills = await this.skillModel.find({ id: { $in: skillIds } }).exec();
    const skillMap = new Map(skills.map((item) => [item.id, item as unknown as Skill]));
    return skillIds.map((skillId) => ({
      skillId,
      skill: skillMap.get(skillId) || null,
    }));
  }

  async getSkillAgents(skillId: string): Promise<Array<{ id: string; name: string }>> {
    const agents = await this.agentModel
      .find({ skills: skillId })
      .sort({ updatedAt: -1 })
      .select({ id: 1, name: 1 })
      .lean()
      .exec();

    return (agents || []).map((agent: any) => ({
      id: String(agent.id || agent._id || ''),
      name: String(agent.name || ''),
    }));
  }

  async getAllSkillAgents(): Promise<Record<string, Array<{ agentId: string; agentName: string }>>> {
    const agents = await this.agentModel
      .find({ skills: { $exists: true, $ne: [] } })
      .select({ id: 1, name: 1, skills: 1 })
      .lean()
      .exec();
    const result: Record<string, Array<{ agentId: string; agentName: string }>> = {};
    for (const agent of agents as any[]) {
      const agentId = String(agent.id || agent._id || '').trim();
      if (!agentId) continue;
      const agentName = String(agent.name || agentId);
      const skillIds = this.uniqueStrings((agent.skills || []).map((item: any) => String(item || '').trim()));
      for (const skillId of skillIds) {
        if (!result[skillId]) {
          result[skillId] = [];
        }
        result[skillId].push({ agentId, agentName });
      }
    }
    return result;
  }

  /**
   * 检测 seed skill 变更（默认扫描 `app/data/seed/skills`）：只返回新增 / 变更的行，不做写库。
   */
  async detectSkillDocChanges(): Promise<SkillDocChangeSet> {
    const docs = await this.skillDocLoaderService.loadDocs();
    const root = this.skillDocLoaderService.getWorkspaceRootPath();
    const entries = docs
      .map((doc) => {
        const payload = buildSkillSeedDoc(doc);
        return { doc, payload, slug: String(payload.slug || '') };
      })
      .filter((entry) => Boolean(entry.slug));

    const slugs = this.uniqueStrings(entries.map((entry) => entry.slug));
    const existedSkills = slugs.length
      ? await this.skillModel
          .find(
            { slug: { $in: slugs } },
            {
              slug: 1,
              name: 1,
              description: 1,
              category: 1,
              tags: 1,
              projectId: 1,
              status: 1,
              metadata: 1,
              content: 1,
              contentType: 1,
              contentHash: 1,
              contentSize: 1,
              builtinForAllBots: 1,
              deployToExecutor: 1,
              perBotIdentity: 1,
            },
          )
          .lean()
          .exec()
      : [];
    const existedBySlug = new Map(
      (existedSkills || []).map((item: any) => [String(item.slug || ''), item]),
    );

    const changes: SkillDocChange[] = [];
    let unchanged = 0;
    for (const entry of entries) {
      const { doc, payload, slug } = entry;
      const relativePath = path.relative(root, doc.filePath);
      const filePath = relativePath && !relativePath.startsWith('..')
        ? relativePath.split(path.sep).join('/')
        : doc.filePath;
      const name = String(payload.name || slug).trim() || slug;
      const existed = existedBySlug.get(slug);
      if (!existed) {
        changes.push({ slug, name, fileName: path.basename(doc.filePath), filePath, changeType: 'new', changedFields: [] });
        continue;
      }
      const changedFields = this.collectChangedFields(existed, payload);
      if (changedFields.length) {
        changes.push({ slug, name, fileName: path.basename(doc.filePath), filePath, changeType: 'updated', changedFields });
      } else {
        unchanged += 1;
      }
    }

    return { scanned: docs.length, unchanged, changes };
  }

  /** seed skill 写库：传 slugs 时只同步选中项（不做删除同步）。 */
  async syncSkillDocsToDb(options?: { slugs?: string[] }): Promise<SkillDocSyncResult> {
    const docs = await this.skillDocLoaderService.loadDocs();
    const requestedSlugs = options?.slugs?.length
      ? new Set(this.uniqueStrings(options.slugs.map((slug) => normalizeSkillSeedSlug(slug))))
      : null;
    const targets = requestedSlugs
      ? docs.filter((doc) => requestedSlugs.has(normalizeSkillSeedSlug(String(buildSkillSeedDoc(doc).slug || ''))))
      : docs;
    const result: SkillDocSyncResult = {
      scanned: docs.length,
      inserted: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      synced: [],
    };

    for (const doc of targets) {
      const synced = await this.syncSingleSkillDoc(doc);
      result.inserted += synced.inserted;
      result.updated += synced.updated;
      result.skipped += synced.skipped;
      result.failed += synced.failed;
      if (synced.inserted || synced.updated) {
        result.synced.push(synced.slug);
      }
      if ((synced.inserted || synced.updated) && synced.builtinForAllBots && synced.skillId) {
        await this.applyBuiltinSkillToAllAgents(synced.skillId);
      }
    }

    return result;
  }

  /** 全员内置回填：把 skill 加入全部 bot 的绑定池与默认激活池（幂等）。 */
  async applyBuiltinSkillToAllAgents(skillId: string): Promise<number> {
    const normalizedSkillId = String(skillId || '').trim();
    if (!normalizedSkillId) return 0;
    const result = await this.agentModel
      .updateMany({}, { $addToSet: { skills: normalizedSkillId, defaultActiveSkillIds: normalizedSkillId } })
      .exec();
    return Number((result as any)?.modifiedCount || 0);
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

  private buildSkillProjection(options?: SkillReadOptions): Record<string, 0> | undefined {
    const projection: Record<string, 0> = {};
    if (options?.includeContent !== true) {
      projection.content = 0;
    }
    if (options?.includeMetadata !== true) {
      projection.metadata = 0;
    }
    return Object.keys(projection).length ? projection : undefined;
  }

  private normalizeOptionalContent(content?: string): string | undefined {
    if (typeof content !== 'string') return undefined;
    const normalized = content.trim();
    return normalized.length ? normalized : undefined;
  }

  private normalizePromptTemplateRef(input: unknown): { scene: string; role: string } | undefined {
    if (input === undefined || input === null) {
      return undefined;
    }
    if (typeof input !== 'object' || Array.isArray(input)) {
      throw new BadRequestException('promptTemplateRef must be an object with scene and role');
    }

    const scene = String((input as any).scene || '').trim();
    const role = String((input as any).role || '').trim();
    if (!scene || !role) {
      throw new BadRequestException('promptTemplateRef requires non-empty scene and role');
    }
    return { scene, role };
  }

  private computeContentHash(content: string): string {
    return createHash('sha256').update(content).digest('hex');
  }

  private skillIndexCacheKey(slug: string): string {
    return `skill:index:${slug}`;
  }

  private skillDetailCacheKey(skillId: string): string {
    return `skill:detail:${skillId}`;
  }

  private skillContentLatestKey(skillId: string): string {
    return `skill:content:latest:${skillId}`;
  }

  private skillContentCacheKey(skillId: string, contentHash: string): string {
    return `skill:content:${skillId}:${contentHash}`;
  }

  private async cacheSkillIndex(skill: Skill): Promise<void> {
    const payload = {
      id: skill.id,
      slug: skill.slug,
      name: skill.name,
      description: skill.description,
      status: skill.status,
      category: skill.category,
      tags: skill.tags || [],
      activationTags: skill.activationTags || [],
      metadata: skill.metadata || {},
      builtinForAllBots: skill.builtinForAllBots === true,
      deployToExecutor: skill.deployToExecutor === true,
      perBotIdentity: skill.perBotIdentity === true,
      updatedAt: (skill as any).updatedAt,
    };
    await this.redisService.set(this.skillIndexCacheKey(skill.slug), JSON.stringify(payload), this.skillIndexCacheTtlSeconds);
  }

  private async cacheSkillDetail(skill: Skill, includeContent: boolean): Promise<void> {
    const payload: Record<string, any> = this.toPlainSkill(skill);
    if (!includeContent) {
      delete payload.content;
    }
    await this.redisService.set(this.skillDetailCacheKey(skill.id), JSON.stringify(payload), this.skillDetailCacheTtlSeconds);
  }

  private async loadSkillDetailFromCache(skillId: string): Promise<Skill | null> {
    const cached = await this.redisService.get(this.skillDetailCacheKey(skillId));
    if (!cached) return null;
    try {
      return JSON.parse(cached) as Skill;
    } catch {
      return null;
    }
  }

  private async cacheSkillContent(
    skillId: string,
    contentHash: string,
    payload: {
      content: string;
      contentType: string;
      contentHash: string;
      contentSize: number;
      contentUpdatedAt?: Date;
    },
  ): Promise<void> {
    await this.redisService.set(
      this.skillContentCacheKey(skillId, contentHash),
      JSON.stringify(payload),
      this.skillContentCacheTtlSeconds,
    );
    await this.redisService.set(this.skillContentLatestKey(skillId), contentHash, this.skillContentCacheTtlSeconds);
  }

  private async invalidateSkillContentCache(skillId: string, oldHash?: string): Promise<void> {
    if (oldHash?.trim()) {
      await this.redisService.del(this.skillContentCacheKey(skillId, oldHash.trim()));
    }
    const latestHash = await this.redisService.get(this.skillContentLatestKey(skillId));
    if (latestHash?.trim()) {
      await this.redisService.del(this.skillContentCacheKey(skillId, latestHash.trim()));
    }
    await this.redisService.del(this.skillContentLatestKey(skillId));
  }

  private async invalidateSkillCaches(skill: Skill): Promise<void> {
    await this.redisService.del(this.skillIndexCacheKey(skill.slug));
    await this.redisService.del(this.skillDetailCacheKey(skill.id));
    await this.invalidateSkillContentCache(skill.id, (skill as any).contentHash);
  }

  private toPlainSkill(skill: Skill): Record<string, any> {
    const doc = skill as any;
    if (typeof doc?.toObject === 'function') {
      return doc.toObject();
    }
    return { ...doc };
  }

  private async invalidateEnabledSkillCacheBySkillIds(skillIds: string[]): Promise<void> {
    const normalizedSkillIds = this.uniqueStrings(skillIds || []);
    if (!normalizedSkillIds.length) return;
    const agents = await this.agentModel
      .find({ skills: { $in: normalizedSkillIds } })
      .select({ id: 1, _id: 1 })
      .lean()
      .exec();
    const agentIds = (agents || [])
      .map((item: any) => String(item.id || item._id || '').trim())
      .filter(Boolean);
    await this.invalidateEnabledSkillCacheByAgentIds(agentIds);
  }

  private async invalidateEnabledSkillCacheByAgentIds(agentIds: string[]): Promise<void> {
    const normalizedAgentIds = this.uniqueStrings(agentIds || []);
    if (!normalizedAgentIds.length) return;
    await Promise.all(
      normalizedAgentIds.map((agentId) => this.redisService.del(this.enabledSkillCacheKey(agentId))),
    );
  }

  private enabledSkillCacheKey(agentId: string): string {
    return `agent:enabled-skills:${agentId}`;
  }

  private buildSkillsQuery(filters?: SkillListFilters): Record<string, any> {
    const conditions: Record<string, any>[] = [];
    if (filters?.status) conditions.push({ status: filters.status });
    if (filters?.category?.trim()) conditions.push({ category: filters.category.trim() });
    if (filters?.projectId === 'global') {
      conditions.push({ $or: [{ projectId: { $exists: false } }, { projectId: null }, { projectId: '' }] });
    } else if (filters?.projectId?.trim()) {
      conditions.push({ projectId: filters.projectId.trim() });
    }
    if (filters?.search?.trim()) {
      const escaped = this.escapeRegex(filters.search.trim());
      const regex = new RegExp(escaped, 'i');
      conditions.push({ $or: [{ name: regex }, { description: regex }, { category: regex }, { tags: regex }] });
    }
    if (conditions.length === 0) return {};
    if (conditions.length === 1) return conditions[0];
    return { $and: conditions };
  }

  private buildSort(filters?: SkillListFilters): Record<string, 1 | -1> {
    const field = filters?.sort === 'name' ? 'name' : filters?.sort === 'category' ? 'category' : 'updatedAt';
    return { [field]: filters?.order === 'asc' ? 1 : -1 };
  }

  private escapeRegex(input: string): string {
    return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private async findAgent(agentId: string): Promise<Agent | null> {
    const byId = await this.agentModel.findById(agentId).exec();
    if (byId) return byId as unknown as Agent;
    return this.agentModel.findOne({ id: agentId }).exec();
  }

  private async syncSingleSkillDoc(doc: LoadedSkillDoc): Promise<{
    inserted: number;
    updated: number;
    skipped: number;
    failed: number;
    slug: string;
    skillId?: string;
    builtinForAllBots: boolean;
  }> {
    const payload = buildSkillSeedDoc(doc) as Record<string, any>;
    const slug = String(payload.slug || '');
    const name = String(payload.name || '').trim();
    const description = String(payload.description || '').trim();
    const builtinForAllBots = payload.builtinForAllBots === true;
    if (!slug || !name || !description) {
      this.logger.warn(`Skip invalid skill doc: ${doc.filePath}`);
      return { inserted: 0, updated: 0, skipped: 1, failed: 0, slug, builtinForAllBots };
    }

    try {
      const existed = await this.skillModel.findOne({ slug }).exec();

      if (!existed) {
        const created = await this.skillModel.create({
          id: uuidv4(),
          ...payload,
        });
        await this.cacheSkillIndex(created as unknown as Skill);
        await this.cacheSkillDetail(created as unknown as Skill, false);
        if (payload.content && payload.contentHash) {
          await this.cacheSkillContent(created.id, payload.contentHash, {
            content: payload.content,
            contentType: payload.contentType,
            contentHash: payload.contentHash,
            contentSize: payload.contentSize,
            contentUpdatedAt: payload.contentUpdatedAt,
          });
        }
        return { inserted: 1, updated: 0, skipped: 0, failed: 0, slug, skillId: created.id, builtinForAllBots };
      }

      const changedFields = this.collectChangedFields(existed, payload);
      if (!changedFields.length) {
        return { inserted: 0, updated: 0, skipped: 1, failed: 0, slug, skillId: existed.id, builtinForAllBots };
      }

      // update 只回写文档字段（系统属性 DB 为准、右区编辑，不回写 seed 默认值）。
      const docPayload: Record<string, any> = { ...payload };
      for (const key of SEED_SYSTEM_PROPERTY_KEYS) {
        delete docPayload[key];
      }
      const updated = await this.skillModel.findOneAndUpdate({ id: existed.id }, docPayload, { new: true }).exec();
      if (!updated) {
        return { inserted: 0, updated: 0, skipped: 0, failed: 1, slug, builtinForAllBots };
      }
      await this.invalidateSkillCaches(existed as unknown as Skill);
      await this.cacheSkillIndex(updated as unknown as Skill);
      await this.cacheSkillDetail(updated as unknown as Skill, false);
      if (payload.content && payload.contentHash) {
        await this.cacheSkillContent(updated.id, payload.contentHash, {
          content: payload.content,
          contentType: payload.contentType,
          contentHash: payload.contentHash,
          contentSize: payload.contentSize,
          contentUpdatedAt: payload.contentUpdatedAt,
        });
      }
      await this.invalidateEnabledSkillCacheBySkillIds([updated.id]);
      return { inserted: 0, updated: 1, skipped: 0, failed: 0, slug, skillId: updated.id, builtinForAllBots };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed syncing skill doc ${doc.filePath}: ${message}`);
      return { inserted: 0, updated: 0, skipped: 0, failed: 1, slug, builtinForAllBots };
    }
  }

  /** 比对 seed 文档与库内记录，只返回发生变化的文档字段（系统属性 status/projectId/flags/activationTags 不参与比对，避免误报）。 */
  private collectChangedFields(existed: SkillDocument | Record<string, any>, next: Record<string, any>): string[] {
    const changed: string[] = [];
    const pushIf = (field: string, isChanged: boolean) => {
      if (isChanged) changed.push(field);
    };

    for (const field of ['content', 'description', 'name', 'category', 'contentType', 'contentHash']) {
      pushIf(field, String((existed as any)[field] ?? '') !== String(next[field] ?? ''));
    }
    pushIf('tags', JSON.stringify(this.uniqueStrings(((existed as any).tags || []).map((tag: any) => String(tag || ''))))
      !== JSON.stringify(this.uniqueStrings((next.tags || []).map((tag: any) => String(tag || '')))));
    pushIf('contentSize', Number((existed as any).contentSize ?? 0) !== Number(next.contentSize ?? 0));
    pushIf('metadata', JSON.stringify((existed as any).metadata || {}) !== JSON.stringify(next.metadata || {}));

    return changed;
  }

  private normalizeBooleanFlag(value: unknown): boolean {
    if (value === true) return true;
    if (typeof value === 'string' && value.trim().toLowerCase() === 'true') return true;
    return false;
  }
}
