/**
 * 数据迁移脚本：agent_bots 回填独立业务主键 `id`（UUID），并把引用 agent 身份的
 * 字段由 Mongo `_id` 统一切换为 `id`（DATA_DEFINITION §1，补齐 PLAN-0299 遗漏的
 * agent_bots 集合）。
 *
 * 背景：PLAN-0299 把 23 个模型切换到独立 `id`，但漏掉了 agent_bots 本身——它的
 * `id` 一直是可选且从不回填，导致 Rock 专属助理自动派发（REQ-0260）的
 * `assertAssignable` 用 `{ id: executorId }` 查不到 bot，指派永远失败
 * （`Bot ... not found`）。本脚本完成 agent 域的 `_id → id` 全量切换。
 *
 * 用法：
 *   npx ts-node -r tsconfig-paths/register scripts/migrate/backfill-agent-bot-id.ts [--dry-run]
 *
 * 幂等：已回填 `id` 的 bot 保持不变；引用字段只替换「恰好等于某个 agent `_id`」的值，
 * 其它值（员工 id / 会话 id 等）不受影响。
 */

import { resolve } from 'path';
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { bootstrapEnv } from '../shared/env-loader';

bootstrapEnv(resolve(__dirname, '../..'));

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/seagull';

/** 引用 agent 身份的（集合 → 顶层字段）清单，`_id → id` 全量切换。 */
const REFERENCE_FIELDS: Array<{ collection: string; fields: string[] }> = [
  { collection: 'seat_claims', fields: ['agentBotId'] },
  { collection: 'work_items', fields: ['executorId'] },
  { collection: 'connector_sessions', fields: ['agentId'] },
  { collection: 'u_employees', fields: ['exclusiveAssistantAgentId', 'aiProxyAgentId'] },
  { collection: 'inner_messages', fields: ['senderAgentId', 'receiverAgentId'] },
  { collection: 'agent_sessions', fields: ['ownerId'] },
  { collection: 'agent_tool_executions', fields: ['agentId'] },
  { collection: 'agent_usage_daily_snapshots', fields: ['agentId'] },
  { collection: 'agent_memos', fields: ['agentId'] },
  { collection: 'connector_events', fields: ['agentId'] },
  { collection: 'agent_action_logs', fields: ['agentId'] },
  { collection: 'agent_messages', fields: ['agentId'] },
  { collection: 'llm_logs', fields: ['agentId', 'agentBotId'] },
  { collection: 'bot_checkins', fields: ['agentId'] },
  { collection: 'operation_logs', fields: ['assistantAgentId'] },
  { collection: 'employee_onboarding', fields: ['assistantAgentId'] },
];

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - agent_bots id backfill + _id -> id reference switch`);

  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  const botsCol = db.collection('agent_bots');

  // 1. 回填 agent_bots.id，并构建 _id(hex) → id(UUID) 映射。
  const bots = await botsCol.find({}).project({ _id: 1, id: 1 }).toArray();
  const idByObjectId = new Map<string, string>();
  let backfill = 0;
  for (const bot of bots) {
    const objectId = String(bot._id);
    const existing = typeof (bot as { id?: unknown }).id === 'string'
      ? String((bot as { id?: unknown }).id).trim()
      : '';
    const newId = existing || randomUUID();
    idByObjectId.set(objectId, newId);
    if (!existing) {
      backfill += 1;
      if (!dryRun) {
        await botsCol.updateOne({ _id: bot._id }, { $set: { id: newId } });
      }
    }
  }
  console.log(`[migrate] agent_bots total=${bots.length} backfillId=${backfill}`);

  // 2. 顶层引用字段 `_id → id`。
  let migratedTotal = 0;
  for (const { collection, fields } of REFERENCE_FIELDS) {
    const col = db.collection(collection);
    let count = 0;
    for (const field of fields) {
      const docs = await col
        .find({ [field]: { $in: [...idByObjectId.keys()] } })
        .project({ _id: 1, [field]: 1 })
        .toArray();
      for (const doc of docs) {
        const oldValue = String(doc[field]);
        const newValue = idByObjectId.get(oldValue);
        if (!newValue || newValue === oldValue) continue;
        count += 1;
        if (!dryRun) {
          await col.updateOne({ _id: doc._id }, { $set: { [field]: newValue } });
        }
      }
    }
    migratedTotal += count;
    console.log(`[migrate] ${collection}: migrated=${count}`);
  }
  console.log(`[migrate] top-level reference fields migrated=${migratedTotal}`);

  // 3. work_items.history 嵌套字段（from/to/actorId 可能为 agent `_id`）。
  const workItemsCol = db.collection('work_items');
  const workItems = await workItemsCol
    .find({ history: { $exists: true, $type: 'array' } })
    .project({ _id: 1, history: 1 })
    .toArray();
  let historyMigrated = 0;
  let historyDocs = 0;
  for (const item of workItems) {
    const history = Array.isArray(item.history) ? item.history : [];
    let changed = false;
    const next = history.map((entry: Record<string, unknown>) => {
      const mapped: Record<string, unknown> = { ...entry };
      for (const key of ['from', 'to', 'actorId']) {
        const value = typeof mapped[key] === 'string' ? mapped[key] : '';
        const newValue = value ? idByObjectId.get(value) : undefined;
        if (newValue && newValue !== value) {
          mapped[key] = newValue;
          changed = true;
          historyMigrated += 1;
        }
      }
      return mapped;
    });
    if (changed) {
      historyDocs += 1;
      if (!dryRun) {
        await workItemsCol.updateOne({ _id: item._id }, { $set: { history: next } });
      }
    }
  }
  console.log(`[migrate] work_items.history migrated=${historyMigrated} docs=${historyDocs}`);

  await mongoose.disconnect();
  console.log(`\n[migrate] Done.${dryRun ? ' (dry run)' : ''}`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[migrate] Failed:', message);
  process.exit(1);
});
