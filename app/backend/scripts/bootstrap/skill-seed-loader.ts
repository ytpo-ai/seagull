/**
 * Rock skill 种子加载器（seed 引导数据 → 写库）。
 * 从 app/data/seed/skills/*.md 读取内置 seed skill（rock 部署/调试 + seagull rd-worker 等），复用 SkillDocLoaderService.parseContent
 * 解析 frontmatter + 正文，按 slug 幂等写入 agent_skills，返回 slug→id 映射供团队 bot 绑定。
 *
 * 注：skill 与 bot 的绑定不再在此硬编码，改由 roles.json 的 skills / defaultActiveSkillIds 字段驱动
 * （见 team-seed-loader.ts 的 seedTeamBots / applyRoleSkillsToBots）。
 *
 * 数据源与脚本分离：本文件只做「读 MD → 写库」，不含业务 skill 内容。
 * 独立运行：npx ts-node -r tsconfig-paths/register scripts/bootstrap/skill-seed-loader.ts [--dry-run]
 * 亦可被 bootstrap worker（REQ-0188）import 复用。
 */
import 'reflect-metadata';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { resolve, join } from 'path';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { SkillDocLoaderService } from '../../apps/agents/src/modules/skills/skill-doc-loader.service';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

// app/data/seed（__dirname = app/backend/scripts/bootstrap）
const SEED_ROOT = resolve(__dirname, '../../../data/seed');
const SKILLS_DIR = join(SEED_ROOT, 'skills');

function normalizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set((items || []).map((i) => String(i || '').trim()).filter(Boolean)));
}

export type SkillSeedResult = {
  total: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  dryRun: boolean;
  skills: Array<{ slug: string; name: string; id: string }>;
};

export async function seedSkillDocs(db: mongoose.mongo.Db, options?: { dryRun?: boolean }): Promise<SkillSeedResult> {
  const dryRun = options?.dryRun === true;
  const files = existsSync(SKILLS_DIR)
    ? readdirSync(SKILLS_DIR)
        .filter((name) => name.toLowerCase().endsWith('.md'))
        .sort()
    : [];

  const loader = new SkillDocLoaderService();
  const skills: Array<{ slug: string; name: string; id: string }> = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const file of files) {
    const raw = readFileSync(join(SKILLS_DIR, file), 'utf8');
    let parsed: ReturnType<SkillDocLoaderService['parseContent']>;
    try {
      parsed = loader.parseContent(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // eslint-disable-next-line no-console
      console.warn(`[skill-seed-loader] parse failed ${file}: ${message}`);
      failed++;
      continue;
    }

    const slug = normalizeSlug(parsed.slug || parsed.name || '');
    const name = String(parsed.name || '').trim();
    const description = String(parsed.description || '').trim();
    if (!slug || !name || !description) {
      skipped++;
      continue;
    }

    const now = new Date();
    const doc: Record<string, unknown> = {
      slug,
      name,
      description,
      category: String(parsed.category || 'general').trim() || 'general',
      tags: uniqueStrings(parsed.tags || []),
      ...(parsed.projectId?.trim() ? { projectId: parsed.projectId.trim() } : {}),
      status: parsed.status || 'active',
      metadata: parsed.metadata || {},
      metadataUpdatedAt: now,
      content: parsed.content,
      contentType: parsed.contentType || 'text/markdown',
      contentHash: parsed.contentHash,
      contentSize: parsed.contentSize || 0,
      ...(parsed.content ? { contentUpdatedAt: now } : {}),
      updatedAt: now,
    };

    if (dryRun) {
      const exists = await db.collection('agent_skills').findOne({ slug });
      exists ? updated++ : created++;
      continue;
    }

    const existing = await db.collection('agent_skills').findOne({ slug });
    if (existing) {
      await db.collection('agent_skills').updateOne({ slug }, { $set: doc });
      skills.push({ slug, name, id: String((existing as { id?: unknown }).id || '') });
      updated++;
    } else {
      const id = uuidv4();
      await db.collection('agent_skills').updateOne(
        { slug },
        {
          $set: doc,
          $setOnInsert: {
            id,
            createdAt: now,
            provenance: { source: 'manual', refRunIds: [] },
          },
        },
        { upsert: true },
      );
      skills.push({ slug, name, id });
      created++;
    }
  }

  return { total: files.length, created, updated, skipped, failed, dryRun, skills };
}

async function main() {
  bootstrapEnv();
  const dryRun = process.argv.slice(2).includes('--dry-run');

  await mongoose.connect(getMongoUri());
  try {
    const db = mongoose.connection.db!;
    const result = await seedSkillDocs(db, { dryRun });
    // eslint-disable-next-line no-console
    console.log('[skill-seed-loader] rock skills:', JSON.stringify(result));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    // eslint-disable-next-line no-console
    console.error(`[skill-seed-loader] failed: ${message}`);
    process.exit(1);
  });
}
