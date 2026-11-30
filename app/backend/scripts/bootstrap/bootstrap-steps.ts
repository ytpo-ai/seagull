/**
 * bootstrap 分步执行器（REQ-0187）。
 * 每个 step 自管 Mongo 连接（connect → 执行 → disconnect），供独立 worker 调用。
 * 步骤：
 *   - admin.init          创建管理员（employees）
 *   - models.init         导入 app/data/seed/models/model-catalog.json → agent_model_registry
 *   - channels.init       创建自定义渠道（可跳过；名称 + 协议端点 + API Key + 模型）
 *   - roles-tools-bots.init 内置工具 + 团队角色 + 半成品 bot
 *   - onboarding-data.init  Onboarding 项目 + 打卡任务（独立引导步骤）
 */
import { join } from 'path';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';
import { hashPassword } from '../../src/shared/utils/password.util';
import { EncryptionUtil } from '../../src/shared/utils/encryption.util';
import { seedBuiltinTools } from '../seed/builtin-tool-seed';
import { resolveFamily, buildModelId } from '../../apps/agents/src/modules/models/model-taxonomy';
import { seedTeamRoles, seedTeamBots } from './team-seed-loader';
import { seedProjects } from './project-seed-loader';
import { seedOnboardingTasks } from './task-seed-loader';
import { seedBuiltinSkills } from './skill-seed-loader';
import { TOOL_ID__CHECKIN_CREATE, TOOL_ID__SEND_INTERNAL_MESSAGE } from '../../apps/agents/src/modules/tools/builtin-tool-definitions';
import {
  SEED_ROOT,
  readJson,
  getBootstrapRecord,
  upsertBootstrapRecord,
  setStepState,
  loadManifestVersion,
} from './bootstrap-state';

async function withDb<T>(fn: (db: mongoose.mongo.Db) => Promise<T>): Promise<T> {
  await mongoose.connect(getMongoUri());
  try {
    return await fn(mongoose.connection.db!);
  } finally {
    await mongoose.disconnect();
  }
}

function emailPattern(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

type WireProtocol = 'chat-completions' | 'openai-responses' | 'anthropic-messages';
const WIRE_PROTOCOL_ORDER: WireProtocol[] = ['chat-completions', 'openai-responses', 'anthropic-messages'];

/** 把 payload.endpoints 归一化为 { protocol: { baseUrl } }，过滤空 baseUrl。 */
function normalizeEndpoints(raw: unknown): Record<string, { baseUrl: string }> {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Record<string, { baseUrl: string }> = {};
  for (const protocol of WIRE_PROTOCOL_ORDER) {
    const value = source[protocol];
    const baseUrl =
      typeof value === 'string'
        ? value
        : value && typeof value === 'object'
          ? (value as { baseUrl?: unknown }).baseUrl
          : undefined;
    const trimmed = String(baseUrl || '').trim();
    if (trimmed) out[protocol] = { baseUrl: trimmed };
  }
  return out;
}

/** 由协议端点推导渠道 type 与主 baseUrl（chat/responses 优先 openai-compatible，仅 messages 才 anthropic）。 */
function deriveProviderTypeAndBaseUrl(endpoints: Record<string, { baseUrl: string }>): {
  type: string;
  baseUrl: string;
} {
  const firstProtocol = WIRE_PROTOCOL_ORDER.find((p) => endpoints[p]);
  const type = firstProtocol === 'anthropic-messages' ? 'anthropic' : 'openai-compatible';
  const baseUrl = firstProtocol ? endpoints[firstProtocol].baseUrl : '';
  return { type, baseUrl };
}

/** 生成脱敏 Key 提示（与渠道管理页一致）。 */
function buildKeyHint(apiKey: string): string {
  if (!apiKey || apiKey.length < 8) return '***';
  return `${apiKey.substring(0, 3)}***${apiKey.substring(apiKey.length - 4)}`;
}

type ModelCatalogEntry = {
  provider: string;
  model: string;
  name?: string;
  cost?: { input?: number; output?: number; cache_read?: number; cache_write?: number; reasoning?: number };
  contextLength?: number;
  maxOutputLength?: number;
  reasoning?: boolean;
  inputModalities?: string[];
  outputModalities?: string[];
  releaseDate?: string;
  status?: string;
};

function deriveCapabilities(entry: ModelCatalogEntry): string[] {
  const caps: string[] = [];
  const input = entry.inputModalities ?? [];
  const output = entry.outputModalities ?? [];
  if (output.includes('text') || input.includes('text')) caps.push('chat');
  if (input.includes('image') || input.includes('video')) caps.push('vision');
  if (output.includes('image')) caps.push('image_gen');
  if (entry.reasoning) caps.push('reasoning');
  if (/(code|coder|codex|devstral)/i.test(`${entry.model} ${entry.name ?? ''}`)) caps.push('code');
  return caps;
}

export async function stepAdminInit(payload?: Record<string, unknown>): Promise<Record<string, unknown>> {
  bootstrapEnv();
  const email = String(payload?.email || '').trim().toLowerCase();
  const name = String(payload?.name || '').trim();
  const password = String(payload?.password || '');

  if (!email || !name || !password) {
    throw new Error('admin.init requires payload.email/name/password');
  }
  if (!emailPattern(email)) {
    throw new Error('Invalid email format');
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters');
  }

  return withDb(async (db) => {
    const existing = await db.collection('u_employees').findOne({ email, type: 'human' });
    if (existing) {
      await setStepState(db, 'admin', { status: 'done', finishedAt: new Date() });
      return { created: false, email };
    }

    const now = new Date();
    await db.collection('u_employees').insertOne({
      id: uuidv4(),
      type: 'human',
      email,
      name,
      passwordHash: hashPassword(password),
      role: 'founder',
      tier: 'admin',
      title: '系统管理员',
      status: 'active',
      joinDate: now,
      shares: 0,
      stockOptions: 0,
      salary: 0,
      capabilities: [],
      permissions: [],
      toolAccess: [],
      allowAIProxy: false,
      meetingPreferences: { autoJoin: true, notifications: true, preferredMeetingTypes: [] },
      performance: {
        overallScore: 0,
        taskCompletionRate: 0,
        codeQuality: 0,
        collaboration: 0,
        innovation: 0,
        efficiency: 0,
        totalEvaluations: 0,
      },
      statistics: {
        totalTasks: 0,
        completedTasks: 0,
        totalTokens: 0,
        totalCost: 0,
        meetingsAttended: 0,
        meetingsHosted: 0,
      },
      createdAt: now,
      updatedAt: now,
    });
    await setStepState(db, 'admin', { status: 'done', finishedAt: new Date() });
    return { created: true, email };
  });
}

export async function stepChannelsInit(payload?: Record<string, unknown>): Promise<Record<string, unknown>> {
  bootstrapEnv();
  const skip = payload?.skip === true;

  return withDb(async (db) => {
    if (skip) {
      await setStepState(db, 'channels', { status: 'skipped', finishedAt: new Date() });
      return { skipped: true };
    }

    const name = String(payload?.name || '').trim();
    const apiKey = String(payload?.apiKey || '').trim();
    const endpoints = normalizeEndpoints(payload?.endpoints);
    const defaultModelId = String(payload?.defaultModelId || '').trim() || undefined;

    if (!name) throw new Error('channels.init requires payload.name');
    if (!apiKey) throw new Error('channels.init requires payload.apiKey');
    if (Object.keys(endpoints).length === 0) {
      throw new Error('channels.init requires at least one protocol endpoint');
    }
    if (!defaultModelId) throw new Error('channels.init requires payload.defaultModelId');

    const { type, baseUrl } = deriveProviderTypeAndBaseUrl(endpoints);

    // 幂等：同名渠道已存在则跳过创建
    const existing = await db.collection('agent_providers').findOne({ name });
    let providerId: string | undefined;
    if (!existing) {
      const inserted = await db.collection('agent_providers').insertOne({
        name,
        type,
        authType: 'api-key',
        baseUrl,
        endpoints,
        apiKeyCiphertext: EncryptionUtil.encrypt(apiKey),
        apiKeyHint: buildKeyHint(apiKey),
        status: 'active',
        supportedModels: [defaultModelId],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      providerId = String(inserted.insertedId);
    } else {
      providerId = String(existing._id);
    }

    // 记录默认模型 + 渠道（_id），供 roles-tools-bots 步骤给 bot 批量绑定默认模型/渠道
    await upsertBootstrapRecord(db, { defaultModelId, defaultProviderId: providerId });
    await setStepState(db, 'channels', { status: 'done', finishedAt: new Date() });
    return { created: !existing, name, defaultModelId };
  });
}

export async function stepModelsInit(): Promise<Record<string, unknown>> {
  bootstrapEnv();
  const catalog = readJson<{ models?: Array<Record<string, unknown>> }>(
    join(SEED_ROOT, 'models', 'model-catalog.json'),
  );
  const models = (Array.isArray(catalog.models) ? catalog.models : []) as ModelCatalogEntry[];

  return withDb(async (db) => {
    const collection = db.collection('agent_model_registry');
    const now = new Date();

    // 0) 读取默认外部渠道白名单并播种（首次播种，不覆盖用户后续修改）
    let whitelistProviders = new Set<string>();
    try {
      const whitelistSeed = readJson<{ key?: string; providers?: string[] }>(
        join(SEED_ROOT, 'models', 'provider-whitelist.json'),
      );
      const key = String(whitelistSeed.key || 'default').trim() || 'default';
      const providers = Array.isArray(whitelistSeed.providers)
        ? Array.from(new Set(whitelistSeed.providers.map((p) => String(p).trim().toLowerCase()).filter(Boolean)))
        : [];
      whitelistProviders = new Set(providers);
      if (providers.length > 0) {
        await db.collection('model_provider_whitelist').updateOne(
          { key },
          { $setOnInsert: { key, providers, createdAt: now, updatedAt: now } },
          { upsert: true },
        );
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn(
        `[bootstrap] import provider whitelist skipped: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }

    // 1) 白名单过滤 + 规范化 + 目录内去重（按 provider+model 与 id 两个唯一键）
    const seen = new Set<string>();
    const docs: Array<Record<string, unknown>> = [];
    for (const entry of models) {
      const provider = String(entry.provider || '').trim().toLowerCase();
      const modelName = String(entry.model || '').trim().toLowerCase();
      if (!provider || !modelName) continue;
      // 白名单过滤：非白名单渠道不在启动时导入（白名单为空时回退为全量导入，避免文件缺失导致空库）
      if (whitelistProviders.size > 0 && !whitelistProviders.has(provider)) continue;
      const pairKey = `${provider}\u0000${modelName}`;
      const id = buildModelId(provider, modelName);
      if (seen.has(pairKey) || seen.has(`id\u0000${id}`)) continue;
      seen.add(pairKey);
      seen.add(`id\u0000${id}`);

      const doc: Record<string, unknown> = {
        id,
        name: String(entry.name || modelName),
        provider,
        model: modelName,
        deprecated: entry.status === 'deprecated',
        source: 'app/data/seed',
        family: resolveFamily(modelName),
        capabilities: deriveCapabilities(entry),
        temperature: entry.reasoning ? 1 : 0.7,
        createdAt: now,
        updatedAt: now,
      };
      if (entry.cost) doc.cost = entry.cost;
      if (entry.contextLength !== undefined) doc.contextLength = entry.contextLength;
      if (entry.maxOutputLength !== undefined) doc.maxOutputLength = entry.maxOutputLength;
      if (entry.releaseDate) doc.releaseDate = entry.releaseDate;
      docs.push(doc);
    }

    // 2) 一次性读出已有 provider+model，避免逐条 findOne
    const existingPairs = await collection
      .find({}, { projection: { provider: 1, model: 1, _id: 0 } })
      .toArray();
    const existingKeys = new Set(
      existingPairs.map((e) => `${String(e.provider)}\u0000${String(e.model)}`),
    );
    const newDocs = docs.filter((d) => !existingKeys.has(`${d.provider}\u0000${d.model}`));

    // 3) 批量写入（分块；ordered:false 容忍偶发重复，仅整块失败才抛出），逐块上报进度
    const total = docs.length;
    let created = 0;
    const INSERT_BATCH = 1000;
    await setStepState(db, 'models', { status: 'running', imported: 0, total, startedAt: new Date() });
    for (let i = 0; i < newDocs.length; i += INSERT_BATCH) {
      const chunk = newDocs.slice(i, i + INSERT_BATCH);
      try {
        const res = await collection.insertMany(chunk, { ordered: false });
        created += res.insertedCount;
      } catch (error) {
        const inserted = Number(
          (error as { result?: { insertedCount?: number } }).result?.insertedCount || 0,
        );
        created += inserted;
        if (inserted === 0) throw error;
      }
      await setStepState(db, 'models', { status: 'running', imported: created, total });
    }

    await setStepState(db, 'models', { status: 'done', imported: created, total, finishedAt: new Date() });
    return { total, created };
  });
}

/** 团队 bot 绑定的默认模型信息（从模型库解析出的完整字段，避免只写裸 id 导致前端展示为空）。 */
type DefaultModelSeed = {
  id: string;
  name: string;
  provider: string;
  model: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
};

/** 按 defaultModelId 从模型库解析完整模型对象；未命中时按 `{provider}/{model}` 派生最小信息兜底。 */
async function resolveDefaultModel(
  db: mongoose.mongo.Db,
  modelId: string | undefined,
): Promise<DefaultModelSeed | undefined> {
  if (!modelId) return undefined;
  const doc = await db.collection('agent_model_registry').findOne({ id: modelId });
  if (doc) {
    return {
      id: String(doc.id || modelId),
      name: String(doc.name || modelId),
      provider: String(doc.provider || '').trim(),
      model: String(doc.model || '').trim(),
      maxTokens: typeof doc.maxTokens === 'number' ? doc.maxTokens : undefined,
      temperature: typeof doc.temperature === 'number' ? doc.temperature : undefined,
      topP: typeof doc.topP === 'number' ? doc.topP : undefined,
    };
  }
  const slash = modelId.indexOf('/');
  const provider = slash > 0 ? modelId.slice(0, slash) : '';
  const model = slash > 0 ? modelId.slice(slash + 1) : modelId;
  return { id: modelId, name: modelId, provider, model };
}

export async function stepRolesToolsBotsInit(payload?: Record<string, unknown>): Promise<Record<string, unknown>> {
  bootstrapEnv();
  const team = String(payload?.team || '').trim();
  if (!team) {
    throw new Error('roles-tools-bots.init requires payload.team');
  }

  // 1. 内置工具（seedBuiltinTools 自管连接）
  const toolResult = await seedBuiltinTools('sync');

  // 2. 团队角色 + 半成品 bot（复用团队模版加载器）
  const teamResult = await withDb(async (db) => {
    const record = await getBootstrapRecord(db);
    const defaultModelId = String(record?.defaultModelId || '').trim() || undefined;
    const defaultProviderId = String(record?.defaultProviderId || '').trim() || undefined;
    const defaultModel = await resolveDefaultModel(db, defaultModelId);
    const roles = await seedTeamRoles(db, team);
    const bots = await seedTeamBots(db, team, { defaultModel, defaultProviderId });
    const builtinSkills = await seedBuiltinSkills(db);
    await upsertBootstrapRecord(db, { installedTeamTemplate: team });
    await setStepState(db, 'roles-tools-bots', { status: 'done', finishedAt: new Date() });
    return { roles, bots, builtinSkills };
  });

  return { toolResult, ...teamResult };
}

export async function stepOnboardingDataInit(): Promise<Record<string, unknown>> {
  bootstrapEnv();

  // 迁移检测（独立连接）：seedManifestVersion 已存在说明是既有实例迁移，roles-tools-bots 步骤可能被跳过。
  const isMigration = await withDb(async (db) => {
    const record = await getBootstrapRecord(db);
    return Number(record?.seedManifestVersion || 0) > 0;
  });

  // 迁移兜底：重跑内置工具同步（seedBuiltinTools 自管连接）；
  // 首次安装时 roles-tools-bots 已同步过，跳过以缩短最后一步耗时。
  const toolResult = isMigration ? await seedBuiltinTools('sync') : { skipped: true };

  // Onboarding 项目 + 打卡任务 + 兜底 skill + 打卡工具默认绑定（幂等）。
  const dataResult = await withDb(async (db) => {
    const projectResult = await seedProjects(db);
    const projectIdBySlug = new Map(
      projectResult.projects.map((p) => [p.slug, p.id] as const),
    );
    const taskResult = await seedOnboardingTasks(db, { projectIdBySlug });
    // 迁移兜底：重跑 skill seed；首次安装时 roles-tools-bots 已 seed 过，跳过。
    const builtinSkills = isMigration ? await seedBuiltinSkills(db) : { skipped: true };
    // 内置默认工具（打卡 + 内部消息）绑定给所有 bot（幂等，始终执行）。
    const checkinBinding = await db.collection('agent_bots').updateMany(
      {},
      {
        $addToSet: { tools: { $each: [TOOL_ID__CHECKIN_CREATE, TOOL_ID__SEND_INTERNAL_MESSAGE] } },
        $set: { updatedAt: new Date() },
      },
    );
    // 全部步骤完成 → 就绪，记录当前 seed manifest 版本
    await upsertBootstrapRecord(db, {
      status: 'ready',
      seedManifestVersion: loadManifestVersion(),
    });
    await setStepState(db, 'onboarding-data', { status: 'done', finishedAt: new Date() });
    return {
      projects: projectResult,
      tasks: taskResult,
      builtinSkills,
      checkinBound: checkinBinding.modifiedCount,
    };
  });

  return { toolResult, ...dataResult };
}
