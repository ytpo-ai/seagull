/**
 * 团队模版加载器（REQ-0186 数据层 → 写库）。
 * 从 app/data/seed/teams/{base,<team>} 读取 roles.json + bot.json，幂等写入：
 *   - agent_roles（按 code 幂等 upsert）
 *   - agents（半成品 bot 骨架，isActive=false，model 按传入的默认模型/渠道绑定；未提供时留空）
 *
 * 数据源与脚本分离：本文件只做「读 JSON → 写库」，不含业务角色数据。
 * 独立运行：npx ts-node -r tsconfig-paths/register scripts/bootstrap/team-seed-loader.ts --team=software-team [--dry-run]
 * 亦可被 bootstrap worker（REQ-0188）import 复用。
 */
import { readFileSync, existsSync } from 'fs';
import { resolve, join } from 'path';
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

// app/data/seed（__dirname = app/backend/scripts/bootstrap）
const SEED_ROOT = resolve(__dirname, '../../../data/seed');

type RoleSeed = {
  id: string;
  code: string;
  name: string;
  tier: string;
  description?: string;
  promptTemplate?: string;
  capabilities?: string[];
  tools?: string[];
  permissions?: string[];
  skills?: string[];
  defaultActiveSkillIds?: string[];
  exposed?: boolean;
  status?: string;
};

type BotDefaults = {
  isActive?: boolean;
  model?: unknown;
  personality?: Record<string, number>;
  learningAbility?: number;
};

/** 团队 bot 绑定的默认模型（完整字段），由 bootstrap 步骤从模型库解析后传入。 */
type DefaultModelSeed = {
  id: string;
  name: string;
  provider: string;
  model: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  /** 默认推理等级（模型能力含 reasoning 时默认开启）。 */
  reasoning?: { enabled: boolean; effort?: string };
};

type BotSeed = { roleCode: string; name: string; seed?: boolean; isActive?: boolean };
type AgentsFile = { defaults?: BotDefaults; bots?: BotSeed[] };

function readJson<T>(filePath: string): T {
  if (!existsSync(filePath)) {
    throw new Error(`Seed data file not found: ${filePath}`);
  }
  return JSON.parse(readFileSync(filePath, 'utf-8')) as T;
}

export function loadTeamRoles(team: string): RoleSeed[] {
  const base = readJson<RoleSeed[]>(join(SEED_ROOT, 'teams', 'base', 'roles.json'));
  const own = readJson<RoleSeed[]>(join(SEED_ROOT, 'teams', team, 'roles.json'));
  return [...base, ...own];
}

export function loadTeamBots(team: string): AgentsFile {
  const base = readJson<AgentsFile>(join(SEED_ROOT, 'teams', 'base', 'bot.json'));
  const own = readJson<AgentsFile>(join(SEED_ROOT, 'teams', team, 'bot.json'));
  return {
    defaults: { ...(base.defaults || {}), ...(own.defaults || {}) },
    bots: [...(base.bots || []), ...(own.bots || [])],
  };
}

function normalizeStrings(items?: string[]): string[] {
  return Array.from(new Set((Array.isArray(items) ? items : []).map((i) => String(i || '').trim()).filter(Boolean)));
}

/** bot 工号格式：1 个大写字母 + 4 位数字（如 B0004）。 */
const BOT_NO_REGEX = /^[A-Z]\d{4}$/;

/** 计算下一个 bot 工号：`B0001` 起递增，超 `B9999` 进位下一字母。 */
function nextBotNo(current: string): string {
  const last = String(current || '').trim();
  if (!BOT_NO_REGEX.test(last)) return 'B0001';
  const letterCode = last.charCodeAt(0);
  const digits = Number(last.slice(1));
  if (digits < 9999) {
    return `${String.fromCharCode(letterCode)}${String(digits + 1).padStart(4, '0')}`;
  }
  return `${String.fromCharCode(letterCode + 1)}0001`;
}

async function derivePermissionsFromTools(db: mongoose.mongo.Db, tools: string[]): Promise<string[]> {
  const normalized = normalizeStrings(tools);
  if (!normalized.length) return [];
  const docs = await db
    .collection('agent_tools')
    .find({ $or: [{ id: { $in: normalized } }, { canonicalId: { $in: normalized } }] })
    .project({ requiredPermissions: 1 })
    .toArray();
  const ids = docs.flatMap((t: any) =>
    (Array.isArray(t.requiredPermissions) ? t.requiredPermissions : []).map((p: any) => String(p?.id || '').trim()).filter(Boolean),
  );
  return normalizeStrings(ids);
}

/** 把角色声明的 skill slug（roles.json）解析为 agent_skills.id；未命中（未 seed）则丢弃。 */
export function resolveRoleSkillIds(
  role: Pick<RoleSeed, 'skills' | 'defaultActiveSkillIds'>,
  skillIdBySlug?: Map<string, string>,
): { skills: string[]; defaultActiveSkillIds: string[] } {
  const resolve = (slugs?: string[]) =>
    normalizeStrings(slugs)
      .map((slug) => skillIdBySlug?.get(slug))
      .filter((id): id is string => Boolean(id));
  return {
    skills: resolve(role.skills),
    defaultActiveSkillIds: resolve(role.defaultActiveSkillIds),
  };
}

export async function seedTeamRoles(db: mongoose.mongo.Db, team: string, options?: { dryRun?: boolean }): Promise<{
  team: string;
  roleCount: number;
  created: number;
  updated: number;
  dryRun: boolean;
}> {
  const dryRun = options?.dryRun === true;
  const roles = loadTeamRoles(team);
  let created = 0;
  let updated = 0;

  for (const seed of roles) {
    const code = String(seed.code || '').trim();
    if (!code) continue;

    const tools = normalizeStrings(seed.tools);
    const manualPermissions = normalizeStrings(seed.permissions);
    const derivedPermissions = dryRun ? [] : await derivePermissionsFromTools(db, tools);
    const permissions = normalizeStrings([...manualPermissions, ...derivedPermissions]);

    const doc = {
      id: seed.id || `role-${code}`,
      code,
      name: String(seed.name || code).trim(),
      tier: String(seed.tier || 'executor'),
      description: seed.description || '',
      promptTemplate: String(seed.promptTemplate || '').trim(),
      capabilities: normalizeStrings(seed.capabilities),
      tools,
      permissions,
      permissionsManual: manualPermissions,
      permissionsDerived: derivedPermissions,
      exposed: seed.exposed !== false,
      status: seed.status === 'inactive' ? 'inactive' : 'active',
      updatedAt: new Date(),
    };

    if (dryRun) {
      const exists = await db.collection('agent_roles').findOne({ code });
      exists ? updated++ : created++;
      continue;
    }

    const existing = await db.collection('agent_roles').findOne({ code });
    if (existing) {
      await db.collection('agent_roles').updateOne({ code }, { $set: doc });
      updated++;
    } else {
      await db.collection('agent_roles').insertOne({ ...doc, createdAt: new Date() });
      created++;
    }
  }

  return { team, roleCount: roles.length, created, updated, dryRun };
}

export async function seedTeamBots(
  db: mongoose.mongo.Db,
  team: string,
  options?: {
    dryRun?: boolean;
    defaultModel?: DefaultModelSeed;
    defaultProviderId?: string;
    skillIdBySlug?: Map<string, string>;
    builtinSkillIds?: string[];
  },
): Promise<{
  team: string;
  botCount: number;
  created: number;
  updated: number;
  dryRun: boolean;
}> {
  const dryRun = options?.dryRun === true;
  const agentsFile = loadTeamBots(team);
  const roles = loadTeamRoles(team);
  const builtinSkillIds = normalizeStrings(options?.builtinSkillIds);
  const roleByCode = new Map(roles.map((r) => [String(r.code || '').trim(), r]));
  const defaults = agentsFile.defaults || {};
  const defaultModel = options?.defaultModel;
  const defaultProviderId = String(options?.defaultProviderId || '').trim() || undefined;
  const skillIdBySlug = options?.skillIdBySlug;
  const model = defaultModel
    ? {
        id: defaultModel.id,
        name: defaultModel.name,
        provider: defaultModel.provider,
        model: defaultModel.model,
        maxTokens: defaultModel.maxTokens || 4096,
        temperature: defaultModel.temperature ?? 0.7,
        topP: defaultModel.topP ?? 1,
        ...(defaultModel.reasoning ? { reasoning: defaultModel.reasoning } : {}),
        ...(defaultProviderId ? { providerId: defaultProviderId } : {}),
      }
    : undefined;

  // bot 工号：稳定身份键，seed 时按系统递增分配（与可变 name 解耦；已有工号的 bot 保持不变）。
  const maxNoDoc = await db.collection('agent_bots').findOne(
    { no: { $exists: true, $nin: [null, ''] } },
    { sort: { no: -1 }, projection: { no: 1 } },
  );
  let cursorNo = nextBotNo(maxNoDoc?.no ? String(maxNoDoc.no).trim() : '');

  let created = 0;
  let updated = 0;

  for (const bot of agentsFile.bots || []) {
    const role = roleByCode.get(String(bot.roleCode || '').trim());
    if (!role) {
      // eslint-disable-next-line no-console
      console.warn(`[team-seed-loader] bot role not found: ${bot.roleCode} (team=${team})`);
      continue;
    }
    const roleId = role.id || `role-${role.code}`;
    const name = String(bot.name || role.name || role.code).trim();
    const isActive = bot.isActive !== undefined ? bot.isActive === true : defaults.isActive === true;
    const resolvedSkills = resolveRoleSkillIds(role, skillIdBySlug);
    const skills = normalizeStrings([...resolvedSkills.skills, ...builtinSkillIds]);
    const defaultActiveSkillIds = normalizeStrings([...resolvedSkills.defaultActiveSkillIds, ...builtinSkillIds]);

    const existing = await db.collection('agent_bots').findOne({ roleId, name });
    const existingNo = existing?.no ? String(existing.no).trim() : '';
    const no = existingNo || cursorNo;
    if (!existingNo) cursorNo = nextBotNo(cursorNo);
    // 独立业务主键 id（DATA_DEFINITION）：存量 bot 缺 id 时回填，否则保持不变（幂等）。
    const botId = existing?.id ? String(existing.id).trim() : randomUUID();

    const doc = {
      id: botId,
      name,
      no,
      roleId,
      tier: role.tier || 'executor',
      systemPrompt: String(role.promptTemplate || '').trim(),
      promptTemplateRef: undefined,
      capabilities: normalizeStrings(role.capabilities),
      tools: normalizeStrings(role.tools),
      skills,
      defaultActiveSkillIds,
      isActive,
      seed: bot.seed === true,
      model,
      personality: defaults.personality || { workEthic: 80, creativity: 75, leadership: 70, teamwork: 80 },
      learningAbility: Number(defaults.learningAbility ?? 80),
      updatedAt: new Date(),
    };

    if (dryRun) {
      existing ? updated++ : created++;
      continue;
    }

    if (existing) {
      await db.collection('agent_bots').updateOne({ roleId, name }, { $set: doc });
      updated++;
    } else {
      await db.collection('agent_bots').insertOne({ ...doc, createdAt: new Date() });
      created++;
    }
  }

  return { team, botCount: (agentsFile.bots || []).length, created, updated, dryRun };
}

/** 迁移兜底：按 roles.json 的 skills/defaultActiveSkillIds 只刷 bot 的技能字段（幂等）；
 * 同时把 builtinSkillIds（全员内置 skill）合并进每个 bot 的绑定池与默认激活池（去重）。 */
export async function applyRoleSkillsToBots(
  db: mongoose.mongo.Db,
  team: string,
  skillIdBySlug?: Map<string, string>,
  builtinSkillIds?: string[],
): Promise<{ team: string; botCount: number; updated: number }> {
  const agentsFile = loadTeamBots(team);
  const roles = loadTeamRoles(team);
  const roleByCode = new Map(roles.map((r) => [String(r.code || '').trim(), r]));
  const builtinIds = normalizeStrings(builtinSkillIds);

  let botCount = 0;
  let updated = 0;
  for (const bot of agentsFile.bots || []) {
    const role = roleByCode.get(String(bot.roleCode || '').trim());
    if (!role) continue;
    const { skills, defaultActiveSkillIds } = resolveRoleSkillIds(role, skillIdBySlug);
    const mergedSkills = normalizeStrings([...skills, ...builtinIds]);
    const mergedDefaultActiveSkillIds = normalizeStrings([...defaultActiveSkillIds, ...builtinIds]);
    if (!mergedSkills.length && !mergedDefaultActiveSkillIds.length) continue;

    botCount++;
    const roleId = role.id || `role-${role.code}`;
    const name = String(bot.name || role.name || role.code).trim();
    const filter = { roleId, name };

    // 角色未声明 skill 的 bot：只补内置 skill，避免 $set 清掉人工绑定。
    if (!skills.length && !defaultActiveSkillIds.length) {
      const res = await db.collection('agent_bots').updateOne(filter, {
        $addToSet: {
          skills: { $each: mergedSkills },
          defaultActiveSkillIds: { $each: mergedDefaultActiveSkillIds },
        },
        $set: { updatedAt: new Date() },
      });
      updated += res.modifiedCount || 0;
      continue;
    }

    const res = await db.collection('agent_bots').updateOne(filter, {
      $set: {
        skills: mergedSkills,
        defaultActiveSkillIds: mergedDefaultActiveSkillIds,
        updatedAt: new Date(),
      },
    });
    updated += res.modifiedCount || 0;
  }

  return { team, botCount, updated };
}

async function main() {
  bootstrapEnv();
  const argv = process.argv.slice(2);
  const teamArg = argv.find((a) => a.startsWith('--team='));
  const team = teamArg ? teamArg.replace('--team=', '').trim() : '';
  const dryRun = argv.includes('--dry-run');

  if (!team) {
    throw new Error('--team=<base|software-team|marketing-team> is required');
  }

  await mongoose.connect(getMongoUri());
  try {
    const db = mongoose.connection.db!;
    const roleResult = await seedTeamRoles(db, team, { dryRun });
    const botResult = await seedTeamBots(db, team, { dryRun });
    // eslint-disable-next-line no-console
    console.log('[team-seed-loader] roles:', JSON.stringify(roleResult));
    // eslint-disable-next-line no-console
    console.log('[team-seed-loader] bots:', JSON.stringify(botResult));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    // eslint-disable-next-line no-console
    console.error(`[team-seed-loader] failed: ${message}`);
    process.exit(1);
  });
}
