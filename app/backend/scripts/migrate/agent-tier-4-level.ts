/**
 * 数据迁移脚本：Agent/AgentRole tier 3 级 → 4 级能力模型（D-005/D-007/D-032）
 *
 * 用法：
 *   npx ts-node -r tsconfig-paths/register scripts/migrate/agent-tier-4-level.ts [--dry-run]
 *
 * 功能：
 *   1. 按 roleCode 重算 agent_roles.tier（不沿用旧 3 级值）。
 *   2. 按 agent.roleId → roleCode → 4 级 tier，回填 agents.tier。
 *
 * 映射（D-007）：
 *   executive-lead / human-resources-manager → core_kernel
 *   product-manager / technical-architect      → manager
 *   其余（含 human-exclusive-assistant）        → executor
 *   （intern 由外部工具临时拉起，不由 roleCode 派生）
 */

import { resolve } from 'path';
import mongoose from 'mongoose';
import { bootstrapEnv } from '../shared/env-loader';
import { getTierByAgentRoleCode } from '../../src/shared/agent-tier';

bootstrapEnv(resolve(__dirname, '../..'));

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-agent-team';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - agent/role tier 3-level → 4-level`);

  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;

  // 1. 加载 agent_roles：id → code
  const roles = await db.collection('agent_roles').find({}).project({ id: 1, code: 1 }).toArray();
  const codeByRoleId = new Map<string, string>();
  for (const role of roles) {
    const roleId = String(role.id || '').trim();
    const code = String(role.code || '').trim();
    if (roleId && code) codeByRoleId.set(roleId, code);
  }
  console.log(`[migrate] Loaded ${codeByRoleId.size} roleId→roleCode mappings`);

  // 2. 重算 agent_roles.tier
  let roleMigrated = 0;
  const roleChanges: Array<{ code: string; from: unknown; to: string }> = [];
  for (const role of roles) {
    const code = String(role.code || '').trim();
    const nextTier = getTierByAgentRoleCode(code);
    if (String(role.tier || '') !== nextTier) {
      roleChanges.push({ code, from: role.tier, to: nextTier });
      if (!dryRun) {
        await db.collection('agent_roles').updateOne(
          { _id: role._id },
          { $set: { tier: nextTier } },
        );
      }
      roleMigrated++;
    }
  }

  // 3. 回填 agents.tier
  const agents = await db.collection('agents').find({}).project({ roleId: 1, tier: 1 }).toArray();
  let agentMigrated = 0;
  const agentNoRole: Array<{ name: string; roleId: string }> = [];
  for (const agent of agents) {
    const roleId = String(agent.roleId || '').trim();
    const code = codeByRoleId.get(roleId) || '';
    if (!code) {
      agentNoRole.push({ name: String(agent.name || ''), roleId });
      continue;
    }
    const nextTier = getTierByAgentRoleCode(code);
    if (String(agent.tier || '') !== nextTier) {
      if (!dryRun) {
        await db.collection('agents').updateOne(
          { _id: agent._id },
          { $set: { tier: nextTier } },
        );
      }
      agentMigrated++;
    }
  }

  console.log('\n=== Migration Report ===');
  console.log(`agent_roles migrated: ${roleMigrated}`);
  console.log(`agents migrated:      ${agentMigrated}`);
  console.log(`agents w/o role:      ${agentNoRole.length}`);
  if (roleChanges.length) {
    console.log('\nRole tier changes:');
    for (const c of roleChanges) console.log(`  ${c.code}: ${c.from} → ${c.to}`);
  }
  if (agentNoRole.length) {
    console.log('\nAgents without resolvable role (skipped):');
    for (const a of agentNoRole) console.log(`  ${a.name || '(unnamed)'} roleId=${a.roleId}`);
  }

  await mongoose.disconnect();
  console.log('\n[migrate] Done');
}

main().catch((error) => {
  console.error('[migrate] Failed:', error.message);
  process.exit(1);
});
