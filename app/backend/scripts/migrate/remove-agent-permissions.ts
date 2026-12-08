/**
 * 数据迁移脚本：删除 `agent_bots.permissions` 字段（REQ-0213）。
 *
 * 背景：工具执行鉴权已收敛为「工具分配即可用」（PLAN-0290 / REQ-0212），
 * `Agent.permissions` 不再参与任何逻辑；本脚本把历史字段从数据库移除，避免残留误导。
 *
 * 用法：
 *   npx ts-node -r tsconfig-paths/register scripts/migrate/remove-agent-permissions.ts [--dry-run]
 *
 * 幂等：只处理仍存在 `permissions` 字段的文档；重复执行不会产生额外写入。
 */

import mongoose from 'mongoose';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

bootstrapEnv();

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - remove agent_bots.permissions`);

  await mongoose.connect(getMongoUri());
  const db = mongoose.connection.db!;
  const col = db.collection('agent_bots');

  const filter = { permissions: { $exists: true } };
  const total = await col.countDocuments(filter);
  console.log(`[migrate] docs with permissions: ${total}`);

  if (!total) {
    await mongoose.disconnect();
    console.log('[migrate] Nothing to do.');
    return;
  }

  if (dryRun) {
    const samples = await col.find(filter).project({ id: 1, name: 1, permissions: 1 }).limit(5).toArray();
    console.log('[migrate] sample:', JSON.stringify(samples, null, 2));
    await mongoose.disconnect();
    console.log('[migrate] dry run finished.');
    return;
  }

  const res = await col.updateMany(filter, {
    $unset: { permissions: '' },
    $set: { updatedAt: new Date() },
  });
  console.log(`[migrate] unset permissions: matched=${res.matchedCount} modified=${res.modifiedCount}`);

  await mongoose.disconnect();
  console.log('[migrate] Done.');
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[migrate] Failed:', message);
  process.exit(1);
});
