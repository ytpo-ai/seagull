import { readFileSync, existsSync } from 'node:fs';
import * as path from 'node:path';
import { OfficialPreset } from '@libs/contracts';

// ============================================================
// 官方渠道预设加载器
// 数据存于 data/official-presets.json（data 驱动，修改无需改代码）。
// 模型清单不再硬编码，按 provider 从模型库（agent_model_registry，已同步 models.dev）解析。
// ============================================================

/** 解析官方预设 JSON 路径（兼容 cwd=app/backend 与 cwd=仓库根两种启动方式）。 */
function resolvePresetsPath(): string {
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, '../data/official-presets.json'), // cwd=app/backend → app/data
    path.resolve(cwd, 'data/official-presets.json'), // cwd=仓库根 → data
    path.resolve(cwd, 'app/data/official-presets.json'), // cwd=仓库根 → app/data
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return candidates[0];
}

function loadPresets(): OfficialPreset[] {
  const filePath = resolvePresetsPath();
  try {
    const raw = readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      // eslint-disable-next-line no-console
      console.warn(`[official-presets] ${filePath} 内容不是数组，回退为空预设列表`);
      return [];
    }
    const presets = parsed.filter(
      (p: any): p is OfficialPreset => Boolean(p && typeof p.key === 'string' && p.key),
    );
    if (presets.length === 0) {
      // eslint-disable-next-line no-console
      console.warn(`[official-presets] ${filePath} 无有效预设`);
    }
    return presets;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn(
      `[official-presets] 读取 ${filePath} 失败：${error instanceof Error ? error.message : 'unknown error'}`,
    );
    return [];
  }
}

export const OFFICIAL_PRESETS: OfficialPreset[] = loadPresets();

// ============================================================
// 工具函数
// ============================================================

/** 按 presetKey 查找预设 */
export function getPresetByKey(key: string): OfficialPreset | undefined {
  return OFFICIAL_PRESETS.find((p) => p.key === key);
}
