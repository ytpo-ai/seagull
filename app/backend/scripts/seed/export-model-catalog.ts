/**
 * 导出模型库本地化快照到 app/data/seed/models/model-catalog.json。
 * 数据源：src/config/models.ts#AVAILABLE_MODELS（@deprecated 静态列表，作为离线兜底快照）。
 * 正式快照应后续改为从 models.dev 目录（ModelPricingService.listCatalog）导出。
 *
 * 用法：cd app/backend && npx ts-node -r tsconfig-paths/register scripts/seed/export-model-catalog.ts
 */
import { writeFileSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import { AVAILABLE_MODELS } from '../../src/config/models';

const outDir = resolve(__dirname, '../../../data/seed/models');
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, 'model-catalog.json');

const payload = {
  version: 1,
  source: 'src/config/models.ts#AVAILABLE_MODELS (deprecated static snapshot)',
  models: AVAILABLE_MODELS,
};

writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n');
// eslint-disable-next-line no-console
console.log(`[export-model-catalog] wrote ${AVAILABLE_MODELS.length} models -> ${outFile}`);
