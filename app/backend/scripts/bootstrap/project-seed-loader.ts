/**
 * 项目种子加载器（seed 引导数据 → 写库）。
 * 从 app/data/seed/projects.json 读取项目定义，幂等写入 projects 集合：
 *   - 管理员：`adminRole` 标记按员工 role 解析（如 `founder` = bootstrap 创建的系统管理员），
 *     亦可直接给 `adminIds` 字面员工 id 数组；解析不到则该项目管理员留空。
 *   - slug 归一化：与 ProjectsService.slugifyName 保持一致（小写 + 保留 [a-z0-9_-]），
 *     使 seed 项目目录名与「云端创建项目」产出一致。
 *
 * 数据源与脚本分离：本文件只做「读 JSON → 写库」，不含业务项目数据。
 * 独立运行：npx ts-node -r tsconfig-paths/register scripts/bootstrap/project-seed-loader.ts [--dry-run]
 * 亦可被 bootstrap worker（REQ-0188）import 复用。
 */
import { readFileSync, existsSync } from 'fs';
import { resolve, join } from 'path';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

// app/data/seed（__dirname = app/backend/scripts/bootstrap）
const SEED_ROOT = resolve(__dirname, '../../../data/seed');

type ProjectSeed = {
  name: string;
  slug?: string;
  description?: string;
  localDirectory?: string;
  externalLink?: string;
  /** 管理员员工 id 列表（字面量，优先于 adminRole）。 */
  adminIds?: string[];
  /** 管理员员工 role 标记（如 'founder'），无 adminIds 时按该 role 解析员工 id。 */
  adminRole?: string;
};

type ProjectsFile = { projects?: ProjectSeed[] };

function readJson<T>(filePath: string): T {
  if (!existsSync(filePath)) {
    throw new Error(`Seed data file not found: ${filePath}`);
  }
  return JSON.parse(readFileSync(filePath, 'utf-8')) as T;
}

export function loadProjects(): ProjectsFile {
  return readJson<ProjectsFile>(join(SEED_ROOT, 'projects.json'));
}

function normalizeStrings(items?: string[]): string[] {
  return Array.from(new Set((Array.isArray(items) ? items : []).map((i) => String(i || '').trim()).filter(Boolean)));
}

/** 与 ProjectsService.slugifyName 保持一致的项目 slug 归一化。 */
function slugifyName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** 解析项目管理员员工 id 列表：优先字面 adminIds，否则按 adminRole 查员工。 */
async function resolveAdminIds(db: mongoose.mongo.Db, seed: ProjectSeed): Promise<string[]> {
  const literal = normalizeStrings(seed.adminIds);
  if (literal.length) return literal;

  const role = String(seed.adminRole || '').trim();
  if (!role) return [];

  const employee = await db.collection('u_employees').findOne({ type: 'human', role });
  if (!employee) {
    // eslint-disable-next-line no-console
    console.warn(`[project-seed-loader] admin employee not found by role: ${role} (project=${seed.name})`);
    return [];
  }
  const id = String((employee as { id?: unknown })?.id || '').trim();
  return id ? [id] : [];
}

export async function seedProjects(
  db: mongoose.mongo.Db,
  options?: { dryRun?: boolean },
): Promise<{
  total: number;
  created: number;
  updated: number;
  skipped: number;
  dryRun: boolean;
  projects: Array<{ slug: string; name: string; id: string }>;
}> {
  const dryRun = options?.dryRun === true;
  const { projects = [] } = loadProjects();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const resolved: Array<{ slug: string; name: string; id: string }> = [];

  for (const seed of projects) {
    const name = String(seed.name || '').trim();
    if (!name) continue;

    const slug = slugifyName(seed.slug || '');
    const adminIds = dryRun ? [] : await resolveAdminIds(db, seed);
    // 成员 = 管理员（与 ProjectsService.createProject 的 adminIds ⊆ memberIds 约定一致）。
    const memberIds = adminIds;

    const doc: Record<string, unknown> = {
      name,
      description: seed.description || '',
      adminIds,
      memberIds,
      isActive: true,
      updatedAt: new Date(),
    };
    if (slug) doc.slug = slug;
    if (seed.localDirectory) doc.localDirectory = seed.localDirectory;
    if (seed.externalLink) doc.externalLink = seed.externalLink;

    const filter = slug ? { slug } : { name };
    if (dryRun) {
      const exists = await db.collection('projects').findOne(filter);
      exists ? updated++ : created++;
      continue;
    }

    const existing = await db.collection('projects').findOne(filter);
    if (existing) {
      // 回填缺失的 `id`（PLAN-0299 `_id` → `id` 迁移前，raw driver 写入未带 id；幂等，重跑不重生成）。
      const set: Record<string, unknown> = { ...doc };
      if (!existing.id) set.id = uuidv4();
      await db.collection('projects').updateOne(filter, { $set: set });
      updated++;
    } else {
      await db.collection('projects').updateOne(
        filter,
        { $set: doc, $setOnInsert: { id: uuidv4(), createdAt: new Date() } },
        { upsert: true },
      );
      created++;
    }

    const saved = await db.collection('projects').findOne(filter);
    if (saved) {
      const savedProject = saved as { id?: unknown; _id?: unknown };
      resolved.push({ slug, name, id: String(savedProject.id || savedProject._id) });
    }
  }

  // 定义里缺少 name 的无效条目。
  const validCount = projects.filter((p) => String(p.name || '').trim()).length;
  skipped = projects.length - validCount;

  return { total: projects.length, created, updated, skipped, dryRun, projects: resolved };
}

async function main() {
  bootstrapEnv();
  const dryRun = process.argv.slice(2).includes('--dry-run');

  await mongoose.connect(getMongoUri());
  try {
    const db = mongoose.connection.db!;
    const result = await seedProjects(db, { dryRun });
    // eslint-disable-next-line no-console
    console.log('[project-seed-loader] projects:', JSON.stringify(result));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    // eslint-disable-next-line no-console
    console.error(`[project-seed-loader] failed: ${message}`);
    process.exit(1);
  });
}
