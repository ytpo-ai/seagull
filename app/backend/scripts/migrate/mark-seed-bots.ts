/**
 * 数据迁移脚本：给 seed base team 的 4 个内置 Bot 回填 `seed: true`（REQ-0199）。
 *
 * 用法：
 *   npx ts-node -r tsconfig-paths/register scripts/migrate/mark-seed-bots.ts [--dry-run]
 *
 * 定位方式：按 `teams/base/bot.json` 中的 { roleCode → roleId, name } 精确匹配，
 * 避免误伤同角色的用户自建 Bot（尤其 `human-exclusive-assistant` 会自动创建「XX 的专属助理」）。
 * 幂等：已标记 `seed: true` 的文档跳过。
 */

import { readFileSync } from 'fs';
import { resolve, join } from 'path';
import mongoose from 'mongoose';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

bootstrapEnv(resolve(__dirname, '../..'));

const SEED_ROOT = resolve(__dirname, '../../../data/seed');

type RoleSeed = { id?: string; code?: string };
type BotSeed = { roleCode?: string; name?: string; seed?: boolean };

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf-8')) as T;
}

function mainTargets(): Array<{ roleId: string; name: string }> {
  const roles = readJson<RoleSeed[]>(join(SEED_ROOT, 'teams', 'base', 'roles.json'));
  const roleByCode = new Map(roles.map((r) => [String(r.code || '').trim(), r]));
  const { bots = [] } = readJson<{ bots?: BotSeed[] }>(join(SEED_ROOT, 'teams', 'base', 'bot.json'));

  const targets: Array<{ roleId: string; name: string }> = [];
  for (const bot of bots) {
    const code = String(bot.roleCode || '').trim();
    const role = roleByCode.get(code);
    if (!role) continue;
    const roleId = String(role.id || `role-${code}`).trim();
    const name = String(bot.name || role.code || code).trim();
    if (!name) continue;
    targets.push({ roleId, name });
  }
  return targets;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - mark seed base-team bots`);

  const targets = mainTargets();
  console.log(`[migrate] targets: ${JSON.stringify(targets)}`);

  await mongoose.connect(getMongoUri());
  const db = mongoose.connection.db!;
  const col = db.collection('agent_bots');

  let matched = 0;
  let updated = 0;
  for (const target of targets) {
    const found = await col.findOne({ roleId: target.roleId, name: target.name });
    if (!found) {
      console.log(`  miss: ${target.roleId} / ${target.name}`);
      continue;
    }
    matched += 1;
    const id = String((found as any)._id);
    const alreadySeeded = (found as any).seed === true;
    console.log(`  ${alreadySeeded ? 'skip(already seed)' : 'mark'}: ${target.roleId} / ${target.name} (${id})`);
    if (!alreadySeeded && !dryRun) {
      const res = await col.updateOne(
        { _id: (found as any)._id },
        { $set: { seed: true, updatedAt: new Date() } },
      );
      updated += res.modifiedCount || 0;
    }
  }

  await mongoose.disconnect();
  console.log(`\n[migrate] Done. matched=${matched} updated=${updated}${dryRun ? ' (dry run)' : ''}`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[migrate] Failed:', message);
  process.exit(1);
});
