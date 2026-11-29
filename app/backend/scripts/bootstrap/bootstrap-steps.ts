/**
 * bootstrap 分步执行器（REQ-0187）。
 * 每个 step 自管 Mongo 连接（connect → 执行 → disconnect），供独立 worker 调用。
 * 步骤：
 *   - admin.init          创建管理员（employees）
 *   - channels.init       从官方预设创建 Provider（可跳过；可选 defaultModelId）
 *   - models.init         导入 app/data/seed/models/model-catalog.json → agent_model_registry
 *   - roles-tools-bots.init 内置工具 + 团队角色 + 半成品 bot
 */
import { join, resolve } from 'path';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';
import { hashPassword } from '../../src/shared/utils/password.util';
import { seedBuiltinTools } from '../seed/builtin-tool-seed';
import { resolveFamily } from '../../apps/agents/src/modules/models/model-taxonomy';
import { seedTeamRoles, seedTeamBots } from './team-seed-loader';
import {
  SEED_ROOT,
  readJson,
  getBootstrapRecord,
  upsertBootstrapRecord,
  setStepState,
  loadManifestVersion,
} from './bootstrap-state';

const OFFICIAL_PRESETS_PATH = resolve(SEED_ROOT, '../official-presets.json');
const OFFICIAL_PRESETS = readJson<Array<Record<string, unknown>>>(OFFICIAL_PRESETS_PATH);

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
  const defaultModelId = String(payload?.defaultModelId || '').trim() || undefined;

  return withDb(async (db) => {
    if (skip) {
      await setStepState(db, 'channels', { status: 'skipped', finishedAt: new Date() });
      return { skipped: true };
    }

    let created = 0;
    for (const preset of OFFICIAL_PRESETS) {
      const key = String(preset.key || '').trim();
      if (!key) continue;
      const existing = await db.collection('providers').findOne({ presetKey: key });
      if (!existing) {
        const formats = Array.isArray(preset.formats) ? (preset.formats as string[]) : [];
        const modelIds = Array.isArray(preset.modelIds) ? (preset.modelIds as string[]) : [];
        await db.collection('providers').insertOne({
          name: String(preset.label || key),
          type: formats[0] || 'openai-compatible',
          authType: 'api-key',
          baseUrl: String(preset.baseUrl || ''),
          apiKeyCiphertext: '',
          apiKeyHint: '未配置',
          status: 'disabled',
          presetKey: key,
          supportedModels: modelIds,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        created++;
      }
    }

    if (defaultModelId) {
      await upsertBootstrapRecord(db, { defaultModelId });
    }
    await setStepState(db, 'channels', { status: 'done', finishedAt: new Date() });
    return { created, defaultModelId };
  });
}

export async function stepModelsInit(): Promise<Record<string, unknown>> {
  bootstrapEnv();
  const catalog = readJson<{ models?: Array<Record<string, unknown>> }>(
    join(SEED_ROOT, 'models', 'model-catalog.json'),
  );
  const models = (Array.isArray(catalog.models) ? catalog.models : []) as ModelCatalogEntry[];

  return withDb(async (db) => {
    let created = 0;
    const now = new Date();
    for (const entry of models) {
      const provider = String(entry.provider || '').trim().toLowerCase();
      const modelName = String(entry.model || '').trim().toLowerCase();
      if (!provider || !modelName) continue;
      const existing = await db.collection('agent_model_registry').findOne({ provider, model: modelName });
      if (existing) continue;

      const doc: Record<string, unknown> = {
        id: `${provider}-${modelName}`,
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

      await db.collection('agent_model_registry').insertOne(doc);
      created++;
    }
    await setStepState(db, 'models', { status: 'done', finishedAt: new Date() });
    return { total: models.length, created };
  });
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
    const roles = await seedTeamRoles(db, team);
    const bots = await seedTeamBots(db, team, { defaultModelId });
    // 全部步骤完成 → 就绪，记录当前 seed manifest 版本
    await upsertBootstrapRecord(db, {
      installedTeamTemplate: team,
      status: 'ready',
      seedManifestVersion: loadManifestVersion(),
    });
    await setStepState(db, 'roles-tools-bots', { status: 'done', finishedAt: new Date() });
    return { roles, bots };
  });

  return { toolResult, ...teamResult };
}
