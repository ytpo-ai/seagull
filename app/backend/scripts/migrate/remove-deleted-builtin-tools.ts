/**
 * 数据迁移脚本：批量移除已删除的内建工具（及其在 agents / agent_roles 中的残留引用）
 *
 * 数据源：`scripts/seed/builtin-tool-seed.ts` 中的 `TOOL_IDS_TO_PURGE_ON_SYNC`
 * （历史/已下线内置工具的 ID 清理列表，单一来源，不复制）。
 *
 * 用法：
 *   npx ts-node -r tsconfig-paths/register scripts/migrate/remove-deleted-builtin-tools.ts [--dry-run]
 *
 * 功能：
 *   1. 从 `agent_tools` 删除已下线内置工具记录（按 id 或 canonicalId）。
 *   2. 从 `agents.tools` 移除已下线工具 ID 引用（bot 直接持有的工具）。
 *   3. 从 `agent_roles.tools` 移除已下线工具 ID 引用（角色工具白名单残留）。
 *
 * 说明：
 *   - 仅处理「工具 ID」；角色/Agent 的 permissions（权限 slug）与工具 ID 不同源，不在本脚本范围。
 *   - 建议先 `--dry-run` 预演，确认无误后再执行写操作。
 */

import { resolve } from 'path';
import mongoose from 'mongoose';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';
import { TOOL_IDS_TO_PURGE_ON_SYNC } from '../seed/builtin-tool-seed';

bootstrapEnv(resolve(__dirname, '../..'));

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const ids = Array.from(
    new Set(
      TOOL_IDS_TO_PURGE_ON_SYNC.map((id) => String(id || '').trim()).filter(Boolean),
    ),
  );

  console.log(
    `[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - remove deleted built-in tools (${ids.length} ids)`,
  );

  await mongoose.connect(getMongoUri());
  const db = mongoose.connection.db!;
  const agents = db.collection<{ tools?: string[] }>('agents');
  const roles = db.collection<{ tools?: string[] }>('agent_roles');

  // 1. agent_tools：删除已下线工具记录
  const toolQuery = { $or: [{ id: { $in: ids } }, { canonicalId: { $in: ids } }] };
  let toolRemoved: number;
  if (dryRun) {
    toolRemoved = await db.collection('agent_tools').countDocuments(toolQuery);
  } else {
    const result = await db.collection('agent_tools').deleteMany(toolQuery);
    toolRemoved = Number(result.deletedCount || 0);
  }

  // 2. agents.tools：移除 bot 工具引用
  const agentQuery = { tools: { $in: ids } };
  let agentMatched: number;
  let agentModified: number;
  if (dryRun) {
    agentMatched = await agents.countDocuments(agentQuery);
    agentModified = 0;
  } else {
    const result = await agents.updateMany(agentQuery, {
      $pull: { tools: { $in: ids } },
    });
    agentMatched = Number(result.matchedCount || 0);
    agentModified = Number(result.modifiedCount || 0);
  }

  // 3. agent_roles.tools：移除角色工具白名单残留
  const roleQuery = { tools: { $in: ids } };
  let roleMatched: number;
  let roleModified: number;
  if (dryRun) {
    roleMatched = await roles.countDocuments(roleQuery);
    roleModified = 0;
  } else {
    const result = await roles.updateMany(roleQuery, {
      $pull: { tools: { $in: ids } },
    });
    roleMatched = Number(result.matchedCount || 0);
    roleModified = Number(result.modifiedCount || 0);
  }

  // 4. agent_toolkits：删除 composio toolkit（迁 MCP，REQ-0182；代码暂时保留）
  const composioToolkitQuery = { id: /^composio\./ };
  let toolkitRemoved: number;
  if (dryRun) {
    toolkitRemoved = await db.collection('agent_toolkits').countDocuments(composioToolkitQuery);
  } else {
    const result = await db.collection('agent_toolkits').deleteMany(composioToolkitQuery);
    toolkitRemoved = Number(result.deletedCount || 0);
  }

  console.log('\n=== Removal Report ===');
  console.log(`agent_tools removed:   ${toolRemoved}`);
  console.log(`agents matched:        ${agentMatched} (modified ${agentModified})`);
  console.log(`agent_roles matched:   ${roleMatched} (modified ${roleModified})`);
  console.log(`agent_toolkits removed: ${toolkitRemoved}`);

  await mongoose.disconnect();
  console.log('\n[migrate] Done');
}

main().catch((error) => {
  console.error('[migrate] Failed:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
