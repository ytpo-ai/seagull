import { readFileSync, existsSync } from 'node:fs';
import * as path from 'node:path';
import { ProviderKind } from '@libs/contracts';

// ============================================================
// 模型分类数据加载器
// 数据存于 app/data/model-families.json（模型系列）与
// app/data/model-providers.json（官方/第三方提供商，扁平数组）。
// 数据驱动，修改 JSON 无需改代码。
// ============================================================

export interface ModelFamily {
  id: string;
  name: string;
  officialProvider?: string;
  matchers: string[];
}

export interface ModelProviderMeta {
  key: string;
  name?: string;
  type: ProviderKind;
}

export const OTHER_FAMILY = 'other';

/** 归一化 slug：lowercase + 非字母数字替换为 '-' + 去首尾 '-'。 */
export function slugify(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** 生成模型唯一 id：`{provider}/{model}`（provider/model 各自 slug 归一化）。 */
export function buildModelId(provider: string, model: string): string {
  return `${slugify(provider)}/${slugify(model)}`;
}

/** 解析数据文件路径（兼容 cwd=app/backend 与 cwd=仓库根两种启动方式）。 */
function resolveDataPath(filename: string): string {
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, `../data/${filename}`), // cwd=app/backend → app/data
    path.resolve(cwd, `data/${filename}`), // cwd=仓库根 → data
    path.resolve(cwd, `app/data/${filename}`), // cwd=仓库根 → app/data
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return candidates[0];
}

function loadJsonArray<T>(filename: string): T[] {
  const filePath = resolveDataPath(filename);
  try {
    const raw = readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      // eslint-disable-next-line no-console
      console.warn(`[model-taxonomy] ${filePath} 内容不是数组，回退为空`);
      return [];
    }
    return parsed as T[];
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn(
      `[model-taxonomy] 读取 ${filePath} 失败：${error instanceof Error ? error.message : 'unknown error'}`,
    );
    return [];
  }
}

function loadModelFamilies(): ModelFamily[] {
  return loadJsonArray<ModelFamily>('model-families.json')
    .filter((f) => Boolean(f && typeof f.id === 'string' && f.id))
    .map((f) => ({
      id: String(f.id).trim(),
      name: String(f.name || f.id).trim(),
      officialProvider: f.officialProvider ? String(f.officialProvider).trim().toLowerCase() : undefined,
      matchers: Array.isArray(f.matchers)
        ? f.matchers.map((m) => String(m).trim().toLowerCase()).filter(Boolean)
        : [],
    }));
}

function loadModelProviders(): ModelProviderMeta[] {
  return loadJsonArray<ModelProviderMeta>('model-providers.json')
    .filter((p) => Boolean(p && typeof p.key === 'string' && p.key))
    .map((p) => ({
      key: String(p.key).trim().toLowerCase(),
      name: p.name ? String(p.name).trim() : undefined,
      type: p.type === 'official' ? 'official' : 'third-party',
    }));
}

export const MODEL_FAMILIES: ModelFamily[] = loadModelFamilies();
export const MODEL_PROVIDERS: ModelProviderMeta[] = loadModelProviders();

/** 按 matchers 顺序对 model 字段做小写子串匹配，返回 family id（未命中 → other）。 */
export function resolveFamily(model: string): string {
  const normalized = String(model || '').trim().toLowerCase();
  if (!normalized) return OTHER_FAMILY;
  for (const family of MODEL_FAMILIES) {
    for (const matcher of family.matchers) {
      if (matcher && normalized.includes(matcher)) return family.id;
    }
  }
  return OTHER_FAMILY;
}

/** 提供商分类：在 official 列表 → official，否则一律 third-party。 */
export function resolveProviderKind(key: string): ProviderKind {
  const normalized = String(key || '').trim().toLowerCase();
  const meta = MODEL_PROVIDERS.find((p) => p.key === normalized);
  return meta?.type === 'official' ? 'official' : 'third-party';
}

/** 提供商友好名：未登记返回 undefined（调用方回退原始 key）。 */
export function resolveProviderName(key: string): string | undefined {
  const normalized = String(key || '').trim().toLowerCase();
  return MODEL_PROVIDERS.find((p) => p.key === normalized)?.name;
}
