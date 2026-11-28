/**
 * 数据迁移脚本：删除 agents.description 字段（REQ-0163）
 *
 * 用法：
 *   npx ts-node -r tsconfig-paths/register scripts/migrate/remove-agent-description.ts [--dry-run]
 *
 * 功能：
 *   对 agents 集合中仍残留 description 字段的历史文档执行 $unset。
 *   该字段已从 schema/类型/代码中移除，历史残留不参与读写，本脚本用于清理存量数据。
 */

import { resolve } from 'path';
import mongoose from 'mongoose';
import { bootstrapEnv } from '../shared/env-loader';

bootstrapEnv(resolve(__dirname, '../..'));

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-agent-team';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - remove agents.description`);

  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;

  const agents = await db
    .collection('agents')
    .find({ description: { $exists: true } })
    .project({ name: 1 })
    .toArray();
  console.log(`[migrate] Found ${agents.length} agents with description field`);

  if (dryRun) {
    if (agents.length) {
      console.log('[migrate] DRY RUN: would remove description from these agents:');
      for (const agent of agents) console.log(`  ${String(agent.name || '(unnamed)')}`);
    }
  } else if (agents.length) {
    const result = await db
      .collection('agents')
      .updateMany({ description: { $exists: true } }, { $unset: { description: 1 } });
    console.log(`[migrate] Removed description from ${result.modifiedCount} agents`);
  }

  await mongoose.disconnect();
  console.log('\n[migrate] Done');
}

main().catch((error) => {
  console.error('[migrate] Failed:', error.message);
  process.exit(1);
});
