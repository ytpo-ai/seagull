/**
 * 数据迁移脚本：agent_api_keys 由 sha256（keyHash）改造为 AES-256-GCM（keyCiphertext + keyFingerprint）（REQ-0166）
 *
 * 用法：
 *   npx ts-node -r tsconfig-paths/register scripts/migrate/agent-api-key-aes-resign.ts [--dry-run]
 *
 * 功能：
 *   1. 将历史文档的 `keyHash` 重命名为 `keyFingerprint`（sha256 值本身即确定性查表指纹，鉴权不回归）。
 *   2. 存量 sha256 不可反解 → 无法回填 `keyCiphertext`；脚本会列出这些 key（需人工重签：生成新 key 并分发给使用方）。
 *
 * 注意：
 *   - 存量 key 经步骤 1 后仍可鉴权（resolveAgentByKey 按 keyFingerprint 查表），但 getKeyPlaintext 返回 null。
 *   - 需内部 runtime 出示明文的 agent，必须由管理员重新生成 key（新 key 会同时写入 keyCiphertext）。
 */

import { resolve } from 'path';
import mongoose from 'mongoose';
import { bootstrapEnv } from '../shared/env-loader';

bootstrapEnv(resolve(__dirname, '../..'));

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-agent-team';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - agent_api_keys AES resign`);

  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const col = db.collection('agent_api_keys');

  // 1) 重命名 keyHash → keyFingerprint（仅处理尚存 keyHash 且无 keyFingerprint 的文档）
  const legacy = await col
    .find({ keyHash: { $exists: true }, keyFingerprint: { $exists: false } })
    .project({ agentId: 1, name: 1, keyPrefix: 1 })
    .toArray();
  console.log(`[migrate] Found ${legacy.length} keys with legacy keyHash (to rename)`);

  if (!dryRun && legacy.length) {
    const renamed = await col.updateMany(
      { keyHash: { $exists: true }, keyFingerprint: { $exists: false } },
      { $rename: { keyHash: 'keyFingerprint' } },
    );
    console.log(`[migrate] Renamed keyHash → keyFingerprint on ${renamed.modifiedCount} keys`);
  }

  // 2) 无 keyCiphertext 的 key（不可反解，需重签）
  const unresolvable = await col
    .find({ keyCiphertext: { $exists: false } })
    .project({ agentId: 1, name: 1, keyPrefix: 1, isActive: 1 })
    .toArray();
  console.log(`[migrate] Found ${unresolvable.length} keys WITHOUT keyCiphertext (plaintext unrecoverable, need re-sign)`);
  for (const key of unresolvable) {
    console.log(
      `  agentId=${String(key.agentId)} name=${String(key.name || 'default')} prefix=${String(key.keyPrefix || '')} active=${Boolean(key.isActive)}`,
    );
  }

  await mongoose.disconnect();
  console.log('\n[migrate] Done');
}

main().catch((error) => {
  console.error('[migrate] Failed:', error.message);
  process.exit(1);
});
