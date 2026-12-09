/**
 * Rock skill 种子加载器（seed 引导数据 → 写库）。
 * 从 app/data/seed/skills/*.md 读取内置 seed skill（rock 部署/调试 + seagull rd-worker 等），
 * 复用 SkillDocLoaderService.loadDocs() + buildSkillSeedDoc() 解析 frontmatter + 正文，
 * 按 slug 幂等写入 agent_skills，返回 slug→id 映射与内置 skill id 供团队 bot 绑定。
 *
 * 注：skill 与 bot 的绑定不再在此硬编码，改由 roles.json 的 skills / defaultActiveSkillIds 字段
 * 与 frontmatter 的 builtinForAllBots 属性驱动（见 team-seed-loader.ts）。
 *
 * 数据源与脚本分离：本文件只做「读 MD → 写库」，不含业务 skill 内容。
 * 独立运行：npx ts-node -r tsconfig-paths/register scripts/bootstrap/skill-seed-loader.ts [--dry-run]
 * 亦可被 bootstrap worker（REQ-0188）import 复用。
 */
import 'reflect-metadata';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import {
  SkillDocLoaderService,
  buildSkillSeedDoc,
} from '../../apps/agents/src/modules/skills/skill-doc-loader.service';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

export type SkillSeedResult = {
  total: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  dryRun: boolean;
  skills: Array<{ slug: string; name: string; id: string }>;
  /** 解析结果中 builtinForAllBots=true 的 skill id（供 seed/migration 回填全员 bot）。 */
  builtinSkillIds: string[];
};

export async function seedSkillDocs(db: mongoose.mongo.Db, options?: { dryRun?: boolean }): Promise<SkillSeedResult> {
  const dryRun = options?.dryRun === true;
  const loader = new SkillDocLoaderService();
  const docs = await loader.loadDocs();

  const skills: Array<{ slug: string; name: string; id: string }> = [];
  const builtinSkillIds: string[] = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const failed = 0;

  for (const doc of docs) {
    const payload = buildSkillSeedDoc(doc);
    const slug = String(payload.slug || '');
    const name = String(payload.name || '').trim();
    const description = String(payload.description || '').trim();
    if (!slug || !name || !description) {
      skipped++;
      continue;
    }

    if (dryRun) {
      const exists = await db.collection('agent_skills').findOne({ slug });
      if (exists) {
        updated++;
        if (payload.builtinForAllBots === true) {
          builtinSkillIds.push(String((exists as { id?: unknown }).id || ''));
        }
      } else {
        created++;
      }
      continue;
    }

    const existing = await db.collection('agent_skills').findOne({ slug });
    if (existing) {
      await db.collection('agent_skills').updateOne({ slug }, { $set: payload });
      skills.push({ slug, name, id: String((existing as { id?: unknown }).id || '') });
      if (payload.builtinForAllBots === true) {
        builtinSkillIds.push(String((existing as { id?: unknown }).id || ''));
      }
      updated++;
    } else {
      const id = uuidv4();
      await db.collection('agent_skills').updateOne(
        { slug },
        {
          $set: payload,
          $setOnInsert: {
            id,
            createdAt: new Date(),
            provenance: { source: 'manual', refRunIds: [] },
          },
        },
        { upsert: true },
      );
      skills.push({ slug, name, id });
      if (payload.builtinForAllBots === true) {
        builtinSkillIds.push(id);
      }
      created++;
    }
  }

  return {
    total: docs.length,
    created,
    updated,
    skipped,
    failed,
    dryRun,
    skills,
    builtinSkillIds: Array.from(new Set(builtinSkillIds.filter(Boolean))),
  };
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
