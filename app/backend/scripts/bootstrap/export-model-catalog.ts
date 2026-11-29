/**
 * 导出模型库离线快照到 app/data/seed/models/model-catalog.json。
 * 数据源：app/data/cache/models-pricing.json（ModelPricingService 持久化的 models.dev 目录快照）。
 * 产出被 bootstrap 的 models.init（stepModelsInit）在首次启动无网络时兜底导入 agent_model_registry。
 *
 * 与 ModelPricingService.listCatalog() 同源：该缓存即 listCatalog() 的内存来源（loadFromLocalCache）。
 * 脚本只做「读缓存 JSON → 写快照」，不依赖 Nest / Mongo / 网络。
 *
 * 用法：cd app/backend && npx ts-node -r tsconfig-paths/register scripts/bootstrap/export-model-catalog.ts
 *   - 需先运行一次后端（或手动刷新），使 models.dev 目录写入 app/data/cache/models-pricing.json
 *   - 可用 MODELS_PRICING_CACHE_PATH 指定缓存文件路径（与 ModelPricingService 一致）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { resolve } from 'path';

interface ModelCatalogCache {
  source?: string;
  updatedAt?: string;
  records?: Array<Record<string, unknown>>;
}

function resolveCachePath(): string {
  const configured = String(process.env.MODELS_PRICING_CACHE_PATH || '').trim();
  if (configured) {
    return configured;
  }
  // 与 ModelPricingService 默认一致（cwd=app/backend → app/data/cache/models-pricing.json）
  return resolve(__dirname, '../../../data/cache/models-pricing.json');
}

const outDir = resolve(__dirname, '../../../data/seed/models');
const outFile = resolve(outDir, 'model-catalog.json');

function main(): void {
  const cachePath = resolveCachePath();
  if (!existsSync(cachePath)) {
    throw new Error(`model pricing cache not found: ${cachePath}. Run the backend once to populate it.`);
  }

  const cache = JSON.parse(readFileSync(cachePath, 'utf-8')) as ModelCatalogCache;
  const records = Array.isArray(cache.records) ? cache.records : [];
  if (records.length === 0) {
    throw new Error(`model pricing cache is empty: ${cachePath}`);
  }

  mkdirSync(outDir, { recursive: true });
  const payload = {
    version: 2,
    source: 'models.dev',
    exportedAt: new Date().toISOString(),
    models: records,
  };
  writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n');
  // eslint-disable-next-line no-console
  console.log(
    `[export-model-catalog] wrote ${records.length} models (cache updatedAt=${cache.updatedAt || 'unknown'}) -> ${outFile}`,
  );
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  // eslint-disable-next-line no-console
  console.error(`[export-model-catalog] failed: ${message}`);
  process.exit(1);
}
