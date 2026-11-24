/**
 * 渠道（Provider）种子脚本：从官方预设初始化渠道和模型
 *
 * 用法：
 *   npm run seed:providers [-- --dry-run]
 *   或 ts-node -r tsconfig-paths/register scripts/seed/provider-seed.ts --dry-run
 *
 * 功能：
 *   1. 遍历 OFFICIAL_PRESETS，为每个预设检查是否已有对应 Provider
 *   2. 无则创建 Provider（status: disabled，不含 API Key）
 *   3. 导入每个预设的模型到 agent_model_registry（upsert 模式）
 */

import { createRequire } from 'module';
import { resolve } from 'path';
import mongoose from 'mongoose';
import { bootstrapEnv } from '../shared/env-loader';

const localRequire = createRequire(__filename);

// Load env
bootstrapEnv(resolve(__dirname, '../..'));

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-agent-team';

// 从官方预设文件导入（避免重复定义）
interface PresetModel {
  id: string;
  name: string;
  model: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  capabilities?: string[];
  contextLength?: number;
  maxOutputLength?: number;
}

interface OfficialPreset {
  key: string;
  label: string;
  category: string;
  formats: string[];
  baseUrl: string;
  models: PresetModel[];
}

const OFFICIAL_PRESETS: OfficialPreset[] = localRequire(
  '../../apps/agents/src/modules/providers/official-presets',
).OFFICIAL_PRESETS;

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[provider-seed] ${dryRun ? 'DRY RUN' : 'LIVE MODE'} - seed providers and models`);
  console.log(`[provider-seed] MongoDB URI: ${MONGO_URI.replace(/\/\/.*@/, '//***@')}`);

  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;

  let providersCreated = 0;
  let providersSkipped = 0;

  for (const preset of OFFICIAL_PRESETS) {
    // 1. 检查 Provider 是否已存在
    const existingProvider = await db.collection('providers').findOne({ presetKey: preset.key });

    if (existingProvider) {
      providersSkipped++;
      console.log(`[provider-seed] 已存在: ${preset.label} (${preset.key})`);
    } else {
      if (!dryRun) {
        await db.collection('providers').insertOne({
          name: preset.label,
          type: preset.formats[0] || 'openai-compatible',
          authType: 'api-key',
          baseUrl: preset.baseUrl,
          apiKeyCiphertext: '', // 无 API Key，disabled 状态
          apiKeyHint: '未配置',
          status: 'disabled',
          presetKey: preset.key,
          supportedModels: preset.modelIds || [],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
      providersCreated++;
      console.log(`[provider-seed] ${dryRun ? '将创建' : '已创建'}: ${preset.label} (${preset.key})`);
    }

    // 2. 模型清单不再由 seed 导入：agent_model_registry 已由 ModelManagementService.syncCatalogToRegistry
    //    从 models.dev 全量同步（含废弃标记）；seed 只负责创建渠道 Provider 文档。
  }

  // 输出报告
  console.log('\n=== Provider Seed Report ===');
  console.log(`Providers created:  ${providersCreated}`);
  console.log(`Providers skipped:  ${providersSkipped}`);
  console.log(`Total presets:      ${OFFICIAL_PRESETS.length}`);
  console.log(`Mode:               ${dryRun ? 'DRY RUN' : 'LIVE'}`);

  if (dryRun) {
    console.log('\nDRY RUN - 未做任何修改。移除 --dry-run 以实际执行。');
  }

  await mongoose.disconnect();
  console.log('\n[provider-seed] Done');
}

main().catch((error) => {
  console.error('[provider-seed] Failed:', error.message);
  process.exit(1);
});
