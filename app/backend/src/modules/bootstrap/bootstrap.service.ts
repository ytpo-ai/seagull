import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { RedisService } from '@libs/infra';
import {
  BOOTSTRAP_COMMAND_QUEUE_KEY,
  BOOTSTRAP_COMMAND_TYPES,
  BootstrapCommand,
  BootstrapCommandType,
  BootstrapStatus,
  resolveBootstrapStatus,
  resolveSeedUpgrade,
  SeedChangelogEntry,
  SeedUpgradeInfo,
} from '@libs/common';
import { SystemBootstrap, SystemBootstrapDocument } from '../../shared/schemas/system-bootstrap.schema';
import { ModelRegistry, ModelRegistryDocument } from '@agent/schemas/model-registry.schema';

@Injectable()
export class BootstrapService {
  constructor(
    @InjectModel(SystemBootstrap.name) private readonly bootstrapModel: Model<SystemBootstrapDocument>,
    @InjectModel(ModelRegistry.name) private readonly modelRegistryModel: Model<ModelRegistryDocument>,
    private readonly redisService: RedisService,
  ) {}

  async getStatus(): Promise<{
    status: BootstrapStatus;
    seedManifestVersion?: number;
    currentManifestVersion: number;
    upgrade?: SeedUpgradeInfo | null;
    steps?: Record<string, unknown>;
    defaultModelId?: string;
    installedTeamTemplate?: string;
  }> {
    const record = await this.bootstrapModel.findOne({}).lean().exec();
    const manifest = this.readManifest();
    const currentManifestVersion = manifest.version;
    const status = resolveBootstrapStatus({
      seedManifestVersion: record?.seedManifestVersion,
      currentManifestVersion,
    });
    const upgrade =
      status === 'migrating'
        ? resolveSeedUpgrade({
            seedManifestVersion: record?.seedManifestVersion,
            currentManifestVersion,
            changelog: manifest.changelog,
          })
        : null;
    return {
      status,
      seedManifestVersion: record?.seedManifestVersion,
      currentManifestVersion,
      upgrade,
      steps: record?.steps,
      defaultModelId: record?.defaultModelId,
      installedTeamTemplate: record?.installedTeamTemplate,
    };
  }

  /** 引导工作总结页数据：读取各 seed 集合的落地数量（供前端展示 + 校验 seed 是否生效）。 */
  async getSummary(): Promise<{
    bots: number;
    skills: number;
    tools: number;
    projects: number;
    tasks: number;
  }> {
    const db = this.bootstrapModel.db;
    const [bots, skills, tools, projects, tasks] = await Promise.all([
      db.collection('agent_bots').countDocuments(),
      db.collection('agent_skills').countDocuments(),
      db.collection('agent_tools').countDocuments({ enabled: { $ne: false } }),
      db.collection('projects').countDocuments({ isActive: true }),
      db.collection('work_items').countDocuments({ type: 'task' }),
    ]);
    return { bots, skills, tools, projects, tasks };
  }

  async listModels(input: {
    keyword?: string;
    provider?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{
    items: Array<{ id: string; name: string; provider: string }>;
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = Math.max(1, Number(input.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(input.pageSize || 20)));
    const skip = (page - 1) * pageSize;

    const filter: Record<string, unknown> = { deprecated: { $ne: true } };
    let provider = String(input.provider || '').trim().toLowerCase();

    // 支持 "渠道/模型关键字" 精确搜索：斜杠前作为渠道（provider）精确过滤，斜杠后作为模型关键字
    let keyword = String(input.keyword || '').trim();
    const slashIdx = keyword.indexOf('/');
    if (slashIdx > 0) {
      const keywordProvider = keyword.slice(0, slashIdx).trim().toLowerCase();
      if (keywordProvider) provider = keywordProvider;
      keyword = keyword.slice(slashIdx + 1).trim();
    }
    if (provider) filter.provider = provider;

    if (keyword) {
      const regex = new RegExp(this.escapeRegex(keyword), 'i');
      filter.$or = [{ name: regex }, { model: regex }, { provider: regex }, { id: regex }];
    }

    const [items, total] = await Promise.all([
      this.modelRegistryModel
        .find(filter)
        .select({ id: 1, name: 1, provider: 1 })
        .sort({ name: 1 })
        .skip(skip)
        .limit(pageSize)
        .lean()
        .exec(),
      this.modelRegistryModel.countDocuments(filter).exec(),
    ]);

    return {
      items: items.map((m) => ({ id: String(m.id), name: String(m.name || m.model), provider: String(m.provider) })),
      total,
      page,
      pageSize,
    };
  }

  async listTeamTemplate(team: string): Promise<{
    team: string;
    bots: Array<{
      roleCode: string;
      name: string;
      roleName: string;
      roleDescription: string;
      tier: string;
    }>;
  }> {
    type RoleSeed = { code?: string; name?: string; description?: string; tier?: string };
    type BotSeed = { roleCode?: string; name?: string };

    const baseRoles = this.readSeedJson<RoleSeed[]>('teams/base/roles.json') || [];
    const teamRoles = this.readSeedJson<RoleSeed[]>(`teams/${team}/roles.json`) || [];
    const roles = [...baseRoles, ...teamRoles];
    const roleByCode = new Map(roles.map((r) => [String(r.code || '').trim(), r]));

    const baseAgents = this.readSeedJson<{ bots?: BotSeed[] }>('teams/base/bot.json');
    const teamAgents = this.readSeedJson<{ bots?: BotSeed[] }>(`teams/${team}/bot.json`);
    const bots = [...(baseAgents?.bots || []), ...(teamAgents?.bots || [])];

    const mapped = bots
      .map((bot) => {
        const roleCode = String(bot.roleCode || '').trim();
        const role = roleByCode.get(roleCode);
        return {
          roleCode,
          name: String(bot.name || role?.name || roleCode).trim(),
          roleName: String(role?.name || '').trim(),
          roleDescription: String(role?.description || '').trim(),
          tier: String(role?.tier || '').trim(),
        };
      })
      .filter((b) => b.roleCode);

    return { team, bots: mapped };
  }

  async dispatch(
    commandType: BootstrapCommandType,
    payload?: Record<string, unknown>,
  ): Promise<{ requestId: string; accepted: boolean }> {
    if (!BOOTSTRAP_COMMAND_TYPES.includes(commandType)) {
      throw new Error(`Unsupported command type: ${String(commandType)}`);
    }
    const command: BootstrapCommand = { requestId: randomUUID(), commandType, payload };
    const pushed = await this.redisService.lpush(BOOTSTRAP_COMMAND_QUEUE_KEY, JSON.stringify(command));
    return { requestId: command.requestId, accepted: pushed > 0 };
  }

  private escapeRegex(input: string): string {
    return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private readSeedJson<T>(relativePath: string): T | null {
    const cwd = process.cwd();
    const candidates = [resolve(cwd, '../data/seed', relativePath), resolve(cwd, 'app/data/seed', relativePath)];
    for (const filePath of candidates) {
      if (!existsSync(filePath)) continue;
      try {
        return JSON.parse(readFileSync(filePath, 'utf-8')) as T;
      } catch {
        // try next candidate
      }
    }
    return null;
  }

  private readManifest(): { version: number; changelog: SeedChangelogEntry[] } {
    const cwd = process.cwd();
    const candidates = [resolve(cwd, '../data/seed/manifest.json'), resolve(cwd, 'app/data/seed/manifest.json')];
    for (const filePath of candidates) {
      if (!existsSync(filePath)) continue;
      try {
        const parsed = JSON.parse(readFileSync(filePath, 'utf-8')) as {
          version?: number;
          changelog?: SeedChangelogEntry[];
        };
        return {
          version: Number(parsed?.version || 0),
          changelog: Array.isArray(parsed?.changelog) ? parsed.changelog : [],
        };
      } catch {
        // try next candidate
      }
    }
    return { version: 0, changelog: [] };
  }
}
