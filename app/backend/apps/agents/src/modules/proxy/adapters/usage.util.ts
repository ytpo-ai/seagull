/**
 * 上游 usage 缓存明细提取。
 *
 * 各家协议把 prefix-cache 命中数放在不同字段：
 * - OpenAI / Responses：`prompt_tokens_details.cached_tokens` / `input_tokens_details.cached_tokens`
 * - DeepSeek：`prompt_cache_hit_tokens`（与 `prompt_tokens_details.cached_tokens` 同义）
 * - Anthropic：`cache_read_input_tokens` / `cache_creation_input_tokens`
 * - Gemini：`usageMetadata.cachedContentTokenCount`
 *
 * 这些字段都是**聚合 prompt 的子集**，缺失或为 0 时一律按“无缓存明细”处理。
 */

/** 归零/非数/缺失统一返回 undefined，避免下游把 0 当成“有该字段”。 */
function positiveCount(value: unknown): number | undefined {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? count : undefined;
}

/**
 * 提取命中 prefix cache 的 prompt token 数。
 * @param usage - 任一协议的上游 usage 对象（宽松读取）。
 * @returns 命中的 token 数；无明细时 undefined。
 */
export function pickCachedTokens(usage: any): number | undefined {
  return (
    positiveCount(usage?.prompt_tokens_details?.cached_tokens) ??
    positiveCount(usage?.input_tokens_details?.cached_tokens) ??
    positiveCount(usage?.cached_tokens) ??
    positiveCount(usage?.prompt_cache_hit_tokens) ??
    positiveCount(usage?.cache_read_input_tokens) ??
    positiveCount(usage?.cachedContentTokenCount)
  );
}

/**
 * 提取写入缓存的 prompt token 数（目前仅 Anthropic 协议上报）。
 * @param usage - 任一协议的上游 usage 对象（宽松读取）。
 * @returns 写入的 token 数；无明细时 undefined。
 */
export function pickCacheWriteTokens(usage: any): number | undefined {
  return positiveCount(usage?.cache_creation_input_tokens);
}

/**
 * 把 Anthropic 口径的三个互斥桶合成聚合 prompt token。
 * Anthropic 的 `input_tokens` 不含缓存读写，OpenAI 口径的 `prompt_tokens` 含。
 * @param usage - Anthropic usage 对象。
 * @returns `input_tokens + cache_read + cache_creation`。
 */
export function aggregatePromptTokens(usage: any): number {
  return (
    (Number(usage?.input_tokens) || 0) +
    (Number(usage?.cache_read_input_tokens) || 0) +
    (Number(usage?.cache_creation_input_tokens) || 0)
  );
}
