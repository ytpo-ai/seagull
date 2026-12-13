/**
 * 会话详情页共用格式化助手：数字千分位、百分数、耗时、金额、本地时间。
 * 缺失值统一显示 `—`；数字列配合 `tabular-nums` 使用。
 */

const INTEGER_FORMATTER = new Intl.NumberFormat('en-US');

export const formatInt = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : INTEGER_FORMATTER.format(value);

/** 千分位 + 可选前缀（如进行中的 `≥`）。 */
export const formatIntWithPrefix = (value: number | null | undefined, prefix = ''): string =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : `${prefix}${INTEGER_FORMATTER.format(value)}`;

/** 缓存命中率：百分数，缺失显示 `—`。 */
export const formatPercent = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : `${Math.round(value)}%`;

export const formatDuration = (ms: number | null | undefined): string => {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 10000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms / 1000)}s`;
};

export const formatCurrency = (value: number | null | undefined): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 6,
    maximumFractionDigits: 6,
  }).format(value);
};

export const formatDateTime = (ms: number | null | undefined): string => {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleString();
};

export const formatClockTime = (ms: number | null | undefined): string => {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleTimeString();
};

/** 将未知结构转成可读 JSON 文本（对象/数组缩进打印，字符串原样返回）。 */
export const stringifyJson = (value: unknown): string => {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};
