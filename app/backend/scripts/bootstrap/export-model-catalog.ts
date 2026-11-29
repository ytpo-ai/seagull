/**
 * 导出模型库离线快照到 app/data/seed/models/model-catalog.json。
 * 数据源：ModelPricingService.listCatalog()（models.dev 目录，含价格/元数据/能力）。
 * 产出被 bootstrap 的 models.init（stepModelsInit）在首次启动无网络时兜底导入 agent_model_registry。
 *
 * 用法：cd app/backend && npx ts-node -r tsconfig-paths/register scripts/bootstrap/export-model-catalog.ts [--from-cache]
 *   - 默认：先从 models.dev 拉取最新目录（manualRefresh），失败则回退本地缓存
 *   - --from-cache：跳过远程刷新，直接导出本地缓存
 */
import { writeFileSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import { NestFactory } from '@nestjs/core';
import { bootstrapEnv } from '../shared/env-loader';
import { AgentsAppModule } from '../../apps/agents/src/app.module';
import { ModelPricingService } from '../../apps/agents/src/modules/models/model-pricing.service';

const outDir = resolve(__dirname, '../../../data/seed/models');
const outFile = resolve(outDir, 'model-catalog.json');

async function main(): Promise<void> {
  bootstrapEnv();
  const fromCache = process.argv.includes('--from-cache');
  // 脚本上下文禁用 agent task worker 的 SSE 副作用（与 seed-runner 一致）
  process.env.AGENT_TASK_SSE_ENABLED = 'false';

  const app = await NestFactory.createApplicationContext(AgentsAppModule);
  try {
    const pricingService = app.get(ModelPricingService);

    if (!fromCache) {
      const refreshed = await pricingService.manualRefresh();
      if (!refreshed.success) {
        // eslint-disable-next-line no-console
        console.warn('[export-model-catalog] models.dev refresh failed, falling back to local cache');
      }
    }

    const catalog = pricingService.listCatalog();
    if (catalog.length === 0) {
      throw new Error('models.dev catalog is empty; ensure network access or a prior refresh');
    }

    mkdirSync(outDir, { recursive: true });
    const payload = {
      version: 2,
      source: 'models.dev',
      exportedAt: new Date().toISOString(),
      models: catalog,
    };
    writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n');
    // eslint-disable-next-line no-console
    console.log(`[export-model-catalog] wrote ${catalog.length} models -> ${outFile}`);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  // eslint-disable-next-line no-console
  console.error(`[export-model-catalog] failed: ${message}`);
  process.exit(1);
});
