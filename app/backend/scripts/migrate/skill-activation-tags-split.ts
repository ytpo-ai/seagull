/**
 * 数据迁移脚本：Skill 激活标签独立 + 系统属性出 metadata（PLAN-0293）。
 *
 * 背景：
 *   - `tags` 原先混存「普通标签」与「激活标签（level:label:rule）」，本脚本把激活标签拆到独立字段 `activationTags`，`tags` 只余普通标签。
 *   - 系统属性（deployToExecutor / builtinForAllBots / perBotIdentity）从 md frontmatter 顶层下沉到 `metadata` 后，
 *     本脚本把仍残留在 `metadata` 里的这些键回填到顶层字段（顶层已有值则保留，避免存量 flags 丢失），并从 `metadata` 剥离。
 *
 * 用法：
 *   npx ts-node -r tsconfig-paths/register scripts/migrate/skill-activation-tags-split.ts [--dry-run]
 *
 * 幂等：只处理仍需要迁移的文档；重复执行不会产生额外写入。
 */

import mongoose from 'mongoose';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

const ACTIVATION_RULES = new Set(['must', 'no', 'enable']);
const SYSTEM_PROPERTY_KEYS = ['builtinForAllBots', 'deployToExecutor', 'perBotIdentity', 'activationTags', 'status', 'projectId'] as const;

/** 判断一个 tag 是否为激活标签（`{level}:{label}:{rule}`，rule ∈ must/no/enable）。 */
function isActivationTag(tag: unknown): boolean {
  const normalized = String(tag ?? '').trim();
  if (!normalized) return false;
  const parts = normalized.split(':');
  return (
    parts.length === 3 &&
    /^[1-9]\d*$/.test(parts[0]) &&
    parts[1].trim().length > 0 &&
    ACTIVATION_RULES.has(parts[2])
  );
}

/** 把 tags 拆成普通标签与激活标签。 */
function splitTags(tags: unknown): { plain: string[]; activation: string[] } {
  const plain: string[] = [];
  const activation: string[] = [];
  for (const tag of Array.isArray(tags) ? tags : []) {
    const normalized = String(tag ?? '').trim();
    if (!normalized) continue;
    if (isActivationTag(normalized)) activation.push(normalized);
    else plain.push(normalized);
  }
  return { plain, activation };
}

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter(Boolean)));
}

bootstrapEnv();

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  // eslint-disable-next-line no-console
  console.log(`[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - skill activationTags split + system props out of metadata`);

  await mongoose.connect(getMongoUri());
  const db = mongoose.connection.db!;
  const col = db.collection('agent_skills');

  const docs = await col
    .find({})
    .project({
      id: 1,
      slug: 1,
      name: 1,
      tags: 1,
      activationTags: 1,
      metadata: 1,
      builtinForAllBots: 1,
      deployToExecutor: 1,
      perBotIdentity: 1,
    })
    .toArray();

  // eslint-disable-next-line no-console
  console.log(`[migrate] total agent_skills docs: ${docs.length}`);

  let changed = 0;
  const samples: Array<Record<string, unknown>> = [];

  for (const doc of docs as any[]) {
    const { plain, activation } = splitTags(doc.tags);
    const existingActivation = Array.isArray(doc.activationTags) ? doc.activationTags : [];
    const mergedActivation = uniqueStrings([...existingActivation, ...activation]);

    const rawMetadata = doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {};
    const metadata = { ...rawMetadata };
    const flagSet: Record<string, boolean> = {};
    let metadataChanged = false;

    for (const key of ['builtinForAllBots', 'deployToExecutor', 'perBotIdentity'] as const) {
      if (metadata[key] !== undefined) {
        // 顶层已有值则保留（存量 flags 不丢），否则从 metadata 回填。
        if (doc[key] === undefined || doc[key] === null) {
          flagSet[key] = metadata[key] === true;
        }
        delete metadata[key];
        metadataChanged = true;
      }
    }
    // 与解析器口径一致：系统属性只进顶层字段，不进 metadata。
    for (const key of ['activationTags', 'status', 'projectId'] as const) {
      if (metadata[key] !== undefined) {
        delete metadata[key];
        metadataChanged = true;
      }
    }

    const $set: Record<string, unknown> = {};
    const tagsChanged = JSON.stringify(uniqueStrings(doc.tags || [])) !== JSON.stringify(plain);
    const activationChanged = JSON.stringify(uniqueStrings(doc.activationTags || [])) !== JSON.stringify(mergedActivation);

    if (tagsChanged) $set.tags = plain;
    if (activationChanged) $set.activationTags = mergedActivation;
    for (const [key, value] of Object.entries(flagSet)) $set[key] = value;
    if (metadataChanged) $set.metadata = metadata;

    if (Object.keys($set).length === 0) continue;

    changed++;
    samples.push({
      slug: doc.slug,
      name: doc.name,
      tags: $set.tags ?? doc.tags,
      activationTags: $set.activationTags ?? doc.activationTags,
      flagSet,
      metadataStripped: metadataChanged,
    });

    if (dryRun) continue;

    await col.updateOne({ _id: doc._id }, { $set });
  }

  if (dryRun && changed) {
    // eslint-disable-next-line no-console
    console.log('[migrate] samples:', JSON.stringify(samples.slice(0, 20), null, 2));
  }

  // eslint-disable-next-line no-console
  console.log(`[migrate] changed=${changed}${dryRun ? ' (dry run)' : ''}`);

  await mongoose.disconnect();
  // eslint-disable-next-line no-console
  console.log('[migrate] Done.');
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  // eslint-disable-next-line no-console
  console.error('[migrate] Failed:', message);
  process.exit(1);
});
