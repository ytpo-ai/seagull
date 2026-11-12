/**
 * 数据迁移脚本：agents.model.provider → agents.model.providerId
 *
 * 用法：
 *   npx ts-node scripts/migrate/agent-model-provider.ts [--dry-run]
 *
 * 功能：
 *   1. 扫描所有包含 model.provider 但无 model.providerId 的 Agent 文档
 *   2. 按 provider 字符串 → presetKey 映射，查找对应渠道
 *   3. 写入 model.providerId，保留 model.provider 字段（兼容期）
 *
 * 映射关系（provider string → presetKey）：
 *   openai → openai
 *   anthropic → anthropic
 *   google → gemini
 *   deepseek → deepseek
 *   mistral → mistral
 *   alibaba → alibaba
 *   moonshotai → moonshot
 *   xai → xai
 *   minimax → minimax
 *   zhipuai → zhipu
 */

import { resolve } from 'path';
import mongoose from 'mongoose';
import { bootstrapEnv } from '../shared/env-loader';

// Load env
bootstrapEnv(resolve(__dirname, '../..'));

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-agent-team';

// provider → presetKey 映射
const PROVIDER_TO_PRESET_MAP: Record<string, string> = {
  openai: 'openai',
  anthropic: 'anthropic',
  google: 'gemini',
  deepseek: 'deepseek',
  mistral: 'mistral',
  alibaba: 'alibaba',
  moonshotai: 'moonshot',
  moonshot: 'moonshot',
  xai: 'xai',
  minimax: 'minimax',
  zhipuai: 'zhipu',
};

interface MigrationRecord {
  agentId: string;
  agentName: string;
  oldProvider: string;
  matchedPresetKey: string | null;
  providerId: string | null;
  status: 'matched' | 'no_provider' | 'no_channel';
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[migrate] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - agent.model.provider → providerId`);

  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;

  // 1. 查找需迁移的 Agent
  const agents = await db
    .collection('agents')
    .find({
      'model.provider': { $exists: true, $ne: '' },
      $or: [
        { 'model.providerId': { $exists: false } },
        { 'model.providerId': null },
        { 'model.providerId': '' },
      ],
    })
    .project({ name: 1, 'model.provider': 1, 'model.model': 1 })
    .toArray();

  console.log(`[migrate] Found ${agents.length} agents to migrate`);

  if (agents.length === 0) {
    console.log('[migrate] Nothing to migrate');
    await mongoose.disconnect();
    return;
  }

  // 2. 查找活跃渠道
  const providers = await db
    .collection('providers')
    .find({ status: 'active' })
    .project({ presetKey: 1, name: 1 })
    .toArray();

  const providerByPresetKey = new Map<string, { _id: string; name: string }>();
  for (const p of providers) {
    if (p.presetKey) {
      providerByPresetKey.set(p.presetKey, { _id: p._id.toString(), name: p.name });
    }
  }

  console.log(`[migrate] Available channels: ${providerByPresetKey.size} (preset keys: ${[...providerByPresetKey.keys()].join(', ')})`);

  // 3. 执行迁移
  const results: MigrationRecord[] = [];
  let migratedCount = 0;

  for (const agent of agents) {
    const oldProvider = String((agent.model as any)?.provider || '').toLowerCase().trim();
    const presetKey = PROVIDER_TO_PRESET_MAP[oldProvider];
    const matchedProvider = presetKey ? providerByPresetKey.get(presetKey) : null;

    const record: MigrationRecord = {
      agentId: agent._id.toString(),
      agentName: agent.name,
      oldProvider,
      matchedPresetKey: presetKey || null,
      providerId: matchedProvider?._id || null,
      status: 'no_provider',
    };

    if (!presetKey) {
      record.status = 'no_provider';
      results.push(record);
      continue;
    }

    if (!matchedProvider) {
      record.status = 'no_channel';
      results.push(record);
      continue;
    }

    record.status = 'matched';

    if (!dryRun) {
      await db.collection('agents').updateOne(
        { _id: agent._id },
        {
          $set: {
            'model.providerId': matchedProvider._id,
          },
        },
      );
    }

    migratedCount++;
    results.push(record);
  }

  // 4. 输出报告
  console.log('\n=== Migration Report ===');
  console.log(`Total:     ${results.length}`);
  console.log(`Matched:   ${results.filter((r) => r.status === 'matched').length}`);
  console.log(`No preset: ${results.filter((r) => r.status === 'no_provider').length}`);
  console.log(`No channel: ${results.filter((r) => r.status === 'no_channel').length}`);
  console.log(`${dryRun ? 'Would migrate' : 'Migrated'}: ${migratedCount}`);

  const matched = results.filter((r) => r.status === 'matched');
  if (matched.length > 0) {
    console.log('\nMatched agents:');
    for (const r of matched) {
      console.log(`  ${r.agentName} (${r.agentId}) ${r.oldProvider} → channel [${r.providerId}]`);
    }
  }

  const noPreset = results.filter((r) => r.status === 'no_provider');
  if (noPreset.length > 0) {
    console.log('\nNo preset mapping:');
    for (const r of noPreset) {
      console.log(`  ${r.agentName} (${r.agentId}) provider=${r.oldProvider}`);
    }
  }

  const noChannel = results.filter((r) => r.status === 'no_channel');
  if (noChannel.length > 0) {
    console.log('\nNo active channel found:');
    for (const r of noChannel) {
      console.log(`  ${r.agentName} (${r.agentId}) presetKey=${r.matchedPresetKey} — create a channel first`);
    }
  }

  await mongoose.disconnect();
  console.log('\n[migrate] Done');
}

main().catch((error) => {
  console.error('[migrate] Failed:', error.message);
  process.exit(1);
});