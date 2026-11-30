/**
 * 任务种子加载器（seed 引导数据 → 写库）。
 * 从 app/data/seed/tasks.json 读取任务定义，幂等写入 work_items 集合：
 *   - 归属项目：`projectSlug` 按传入的 slug → 项目 _id 映射解析；也可直接给 `projectId`。
 *   - 不指定执行者（executorId 置空 = 任务池），体现「云端 → Rock 任务下发」的领取体验。
 *
 * 数据源与脚本分离：本文件只做「读 JSON → 写库」，不含业务任务数据。
 * 独立运行：npx ts-node -r tsconfig-paths/register scripts/bootstrap/task-seed-loader.ts [--dry-run]
 * 亦可被 bootstrap worker（REQ-0188）import 复用。
 */
import { readFileSync, existsSync } from 'fs';
import { resolve, join } from 'path';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

// app/data/seed（__dirname = app/backend/scripts/bootstrap）
const SEED_ROOT = resolve(__dirname, '../../../data/seed');

type TaskSeed = {
  title: string;
  description?: string;
  type?: 'task' | 'requirement';
  projectSlug?: string;
  projectId?: string;
  priority?: string;
  tags?: string[];
  skills?: string[];
};

type TasksFile = { tasks?: TaskSeed[] };

function readJson<T>(filePath: string): T {
  if (!existsSync(filePath)) {
    throw new Error(`Seed data file not found: ${filePath}`);
  }
  return JSON.parse(readFileSync(filePath, 'utf-8')) as T;
}

export function loadTasks(): TasksFile {
  return readJson<TasksFile>(join(SEED_ROOT, 'tasks.json'));
}

function normalizeStrings(items?: string[]): string[] {
  return Array.from(new Set((Array.isArray(items) ? items : []).map((i) => String(i || '').trim()).filter(Boolean)));
}

export async function seedOnboardingTasks(
  db: mongoose.mongo.Db,
  options?: { dryRun?: boolean; projectIdBySlug?: Map<string, string> },
): Promise<{ total: number; created: number; updated: number; skipped: number; dryRun: boolean }> {
  const dryRun = options?.dryRun === true;
  const projectIdBySlug = options?.projectIdBySlug || new Map<string, string>();
  const { tasks = [] } = loadTasks();

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const seed of tasks) {
    const title = String(seed.title || '').trim();
    if (!title) continue;

    const type = seed.type === 'requirement' ? 'requirement' : 'task';
    const projectId = resolveProjectId(seed, projectIdBySlug);
    const tags = normalizeStrings(seed.tags);
    const skills = normalizeStrings(seed.skills);

    const doc: Record<string, unknown> = {
      id: uuidv4(),
      type,
      title,
      description: seed.description || '',
      status: 'pending',
      isBlocked: false,
      executorId: null,
      ...(projectId ? { projectId } : {}),
      ...(seed.priority ? { priority: seed.priority } : {}),
      tags: tags.length ? tags : [],
      skills: skills.length ? skills : [],
      history: [
        {
          from: '',
          to: '',
          action: 'created',
          at: new Date().toISOString(),
        },
      ],
      updatedAt: new Date(),
    };

    const filter = { type, title };
    if (dryRun) {
      const exists = await db.collection('work_items').findOne(filter);
      exists ? updated++ : created++;
      continue;
    }

    const existing = await db.collection('work_items').findOne(filter);
    if (existing) {
      // 仅对齐描述/项目归属/优先级，不重置执行状态与历史。
      await db.collection('work_items').updateOne(filter, {
        $set: {
          description: doc.description,
          ...(projectId ? { projectId } : {}),
          ...(seed.priority ? { priority: seed.priority } : {}),
          tags: doc.tags,
          skills: doc.skills,
          updatedAt: new Date(),
        },
      });
      updated++;
    } else {
      await db.collection('work_items').updateOne(
        filter,
        { $set: doc, $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
      );
      created++;
    }
  }

  const validCount = tasks.filter((t) => String(t.title || '').trim()).length;
  skipped = tasks.length - validCount;

  return { total: tasks.length, created, updated, skipped, dryRun };
}

function resolveProjectId(seed: TaskSeed, projectIdBySlug: Map<string, string>): string {
  const literal = String(seed.projectId || '').trim();
  if (literal) return literal;
  const slug = String(seed.projectSlug || '').trim().toLowerCase();
  return projectIdBySlug.get(slug) || '';
}

async function main() {
  bootstrapEnv();
  const dryRun = process.argv.slice(2).includes('--dry-run');

  await mongoose.connect(getMongoUri());
  try {
    const db = mongoose.connection.db!;
    const result = await seedOnboardingTasks(db, { dryRun });
    // eslint-disable-next-line no-console
    console.log('[task-seed-loader] tasks:', JSON.stringify(result));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    // eslint-disable-next-line no-console
    console.error(`[task-seed-loader] failed: ${message}`);
    process.exit(1);
  });
}
