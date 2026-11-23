import { AIModel } from '../shared/types';

/**
 * @deprecated 自模型渠道化改造后，请使用 Provider CRUD API (POST /api/providers)
 * 和 agent_model_registry 集合管理模型。
 * 本静态数组仅保留用于存量 seed 脚本兼容，新代码不应引用。
 */
export const AVAILABLE_MODELS: AIModel[] = [
  // ============================================================
  // OpenAI Models
  // ============================================================
  // --- GPT-5.x flagship ---
  { id: 'gpt-5.4-pro', name: 'GPT-5.4 Pro', provider: 'openai', model: 'gpt-5.4-pro', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.4', name: 'GPT-5.4', provider: 'openai', model: 'gpt-5.4', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.4-mini', name: 'GPT-5.4 Mini', provider: 'openai', model: 'gpt-5.4-mini', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.4-nano', name: 'GPT-5.4 Nano', provider: 'openai', model: 'gpt-5.4-nano', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.2-pro', name: 'GPT-5.2 Pro', provider: 'openai', model: 'gpt-5.2-pro', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.2', name: 'GPT-5.2', provider: 'openai', model: 'gpt-5.2', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5-pro', name: 'GPT-5 Pro', provider: 'openai', model: 'gpt-5-pro', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5', name: 'GPT-5', provider: 'openai', model: 'gpt-5', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5-mini', name: 'GPT-5 Mini', provider: 'openai', model: 'gpt-5-mini', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5-nano', name: 'GPT-5 Nano', provider: 'openai', model: 'gpt-5-nano', maxTokens: 32768, temperature: 0.7, topP: 1 },
  // --- Codex (code-focused) ---
  { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex', provider: 'openai', model: 'gpt-5.3-codex', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.3-codex-spark', name: 'GPT-5.3 Codex Spark', provider: 'openai', model: 'gpt-5.3-codex-spark', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.2-codex', name: 'GPT-5.2 Codex', provider: 'openai', model: 'gpt-5.2-codex', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.1-codex', name: 'GPT-5.1 Codex', provider: 'openai', model: 'gpt-5.1-codex', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5.1-codex-mini', name: 'GPT-5.1 Codex Mini', provider: 'openai', model: 'gpt-5.1-codex-mini', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-5-codex', name: 'GPT-5 Codex', provider: 'openai', model: 'gpt-5-codex', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'codex-mini-latest', name: 'Codex Mini', provider: 'openai', model: 'codex-mini-latest', maxTokens: 32768, temperature: 0.7, topP: 1 },
  // --- GPT-4.x ---
  { id: 'gpt-4.1', name: 'GPT-4.1', provider: 'openai', model: 'gpt-4.1', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini', provider: 'openai', model: 'gpt-4.1-mini', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-4.1-nano', name: 'GPT-4.1 Nano', provider: 'openai', model: 'gpt-4.1-nano', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'gpt-4o', name: 'GPT-4o', provider: 'openai', model: 'gpt-4o', maxTokens: 4096, temperature: 0.7, topP: 1 },
  { id: 'gpt-4o-mini', name: 'GPT-4o Mini', provider: 'openai', model: 'gpt-4o-mini', maxTokens: 4096, temperature: 0.7, topP: 1 },
  { id: 'gpt-4', name: 'GPT-4', provider: 'openai', model: 'gpt-4', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo', provider: 'openai', model: 'gpt-3.5-turbo', maxTokens: 4096, temperature: 0.7, topP: 1 },
  // --- o-series reasoning ---
  { id: 'o3-pro', name: 'o3 Pro', provider: 'openai', model: 'o3-pro', maxTokens: 32768, temperature: 1, topP: 1 },
  { id: 'o3', name: 'o3', provider: 'openai', model: 'o3', maxTokens: 32768, temperature: 1, topP: 1 },
  { id: 'o3-mini', name: 'o3 Mini', provider: 'openai', model: 'o3-mini', maxTokens: 65536, temperature: 1, topP: 1 },
  { id: 'o4-mini', name: 'o4 Mini', provider: 'openai', model: 'o4-mini', maxTokens: 65536, temperature: 1, topP: 1 },
  { id: 'o1-preview', name: 'o1 Preview', provider: 'openai', model: 'o1-preview', maxTokens: 32768, temperature: 1, topP: 1 },
  { id: 'o1-mini', name: 'o1 Mini', provider: 'openai', model: 'o1-mini', maxTokens: 65536, temperature: 1, topP: 1 },

  // ============================================================
  // Anthropic (Claude) Models
  // ============================================================
  { id: 'claude-opus-4-6', name: 'Claude Opus 4.6', provider: 'anthropic', model: 'claude-opus-4-6', maxTokens: 128000, temperature: 0.7, topP: 1 },
  { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', provider: 'anthropic', model: 'claude-sonnet-4-6', maxTokens: 64000, temperature: 0.7, topP: 1 },
  { id: 'claude-opus-4-5', name: 'Claude Opus 4.5', provider: 'anthropic', model: 'claude-opus-4-5', maxTokens: 64000, temperature: 0.7, topP: 1 },
  { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5', provider: 'anthropic', model: 'claude-sonnet-4-5', maxTokens: 64000, temperature: 0.7, topP: 1 },
  { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', provider: 'anthropic', model: 'claude-haiku-4-5', maxTokens: 64000, temperature: 0.7, topP: 1 },
  { id: 'claude-opus-4-1', name: 'Claude Opus 4.1', provider: 'anthropic', model: 'claude-opus-4-1', maxTokens: 128000, temperature: 0.7, topP: 1 },
  { id: 'claude-sonnet-4-0', name: 'Claude Sonnet 4.0', provider: 'anthropic', model: 'claude-sonnet-4-0', maxTokens: 64000, temperature: 0.7, topP: 1 },

  // ============================================================
  // Google (Gemini) Models
  // ============================================================
  { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro', provider: 'google', model: 'gemini-3.1-pro-preview', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'gemini-3-pro-preview', name: 'Gemini 3 Pro', provider: 'google', model: 'gemini-3-pro-preview', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash', provider: 'google', model: 'gemini-3-flash-preview', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', provider: 'google', model: 'gemini-2.5-pro', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', provider: 'google', model: 'gemini-2.5-flash', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', provider: 'google', model: 'gemini-2.0-flash', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro', provider: 'google', model: 'gemini-1.5-pro', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash', provider: 'google', model: 'gemini-1.5-flash', maxTokens: 8192, temperature: 0.7, topP: 1 },

  // ============================================================
  // DeepSeek Models
  // ============================================================
  { id: 'deepseek-flash', name: 'DeepSeek Flash', provider: 'deepseek', model: 'deepseek-flash', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', provider: 'deepseek', model: 'deepseek-v4-pro', maxTokens: 8192, temperature: 0.7, topP: 1 },

  // ============================================================
  // Mistral Models
  // ============================================================
  { id: 'mistral-large', name: 'Mistral Large 3', provider: 'mistral', model: 'mistral-large-latest', maxTokens: 131072, temperature: 0.7, topP: 1 },
  { id: 'mistral-medium', name: 'Mistral Medium 3.5', provider: 'mistral', model: 'mistral-medium-latest', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'mistral-small', name: 'Mistral Small 4', provider: 'mistral', model: 'mistral-small-latest', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'codestral', name: 'Codestral 25.08', provider: 'mistral', model: 'codestral-latest', maxTokens: 8192, temperature: 0.7, topP: 1 },

  // ============================================================
  // Alibaba (Qwen) Models
  // ============================================================
  { id: 'qwen-max', name: 'Qwen Max', provider: 'alibaba', model: 'qwen-max', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'qwen4-max', name: 'Qwen4 Max', provider: 'alibaba', model: 'qwen4-max', maxTokens: 131072, temperature: 0.7, topP: 1 },
  { id: 'qwen3.8-max', name: 'Qwen3.8 Max', provider: 'alibaba', model: 'qwen3.8-max', maxTokens: 131072, temperature: 0.7, topP: 1 },
  { id: 'qwen3.6-plus', name: 'Qwen3.6 Plus', provider: 'alibaba', model: 'qwen3.6-plus', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'qwen3.5-plus', name: 'Qwen3.5 Plus', provider: 'alibaba', model: 'qwen3.5-plus', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'qwen3-coder-plus', name: 'Qwen3 Coder Plus', provider: 'alibaba', model: 'qwen3-coder-plus', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'qwen3-coder-flash', name: 'Qwen3 Coder Flash', provider: 'alibaba', model: 'qwen3-coder-flash', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'qwen-plus', name: 'Qwen Plus', provider: 'alibaba', model: 'qwen-plus', maxTokens: 8192, temperature: 0.7, topP: 1 },
  { id: 'qwen-flash', name: 'Qwen Flash', provider: 'alibaba', model: 'qwen-flash', maxTokens: 8192, temperature: 0.7, topP: 1 },

  // ============================================================
  // Moonshot (Kimi) Models — provider = moonshotai
  // ============================================================
  { id: 'kimi-k3.1-pro', name: 'Kimi K3.1 Pro', provider: 'moonshotai', model: 'kimi-k3.1-pro', maxTokens: 32768, temperature: 1, topP: 0.95 },
  { id: 'kimi-k3', name: 'Kimi K3', provider: 'moonshotai', model: 'kimi-k3', maxTokens: 32768, temperature: 1, topP: 0.95 },
  { id: 'kimi-k2.7-code', name: 'Kimi K2.7 Code', provider: 'moonshotai', model: 'kimi-k2.7-code', maxTokens: 32768, temperature: 1, topP: 0.95 },
  { id: 'kimi-k2.6', name: 'Kimi K2.6', provider: 'moonshotai', model: 'kimi-k2.6', maxTokens: 32768, temperature: 1, topP: 0.95 },

  // ============================================================
  // xAI (Grok) Models
  // ============================================================
  { id: 'grok-4', name: 'Grok 4', provider: 'xai', model: 'grok-4', maxTokens: 32768, temperature: 0.7, topP: 1 },
  { id: 'grok-3', name: 'Grok 3', provider: 'xai', model: 'grok-3', maxTokens: 32768, temperature: 0.7, topP: 1 },

  // ============================================================
  // MiniMax Models
  // ============================================================
  { id: 'minimax-m3', name: 'MiniMax M3', provider: 'minimax', model: 'minimax-m3', maxTokens: 131072, temperature: 0.7, topP: 1 },

  // ============================================================
  // Zhipu AI (GLM) Models — provider = zhipuai
  // ============================================================
  { id: 'glm-5.3', name: 'GLM-5.3', provider: 'zhipuai', model: 'glm-5.3', maxTokens: 131072, temperature: 0.7, topP: 1 },
  { id: 'glm-5.3-flash', name: 'GLM-5.3 Flash', provider: 'zhipuai', model: 'glm-5.3-flash', maxTokens: 131072, temperature: 0.7, topP: 1 },
];

export const MODEL_CATEGORIES: Record<string, { name: string; color: string }> = {
  openai: { name: 'OpenAI', color: '#10a37f' },
  anthropic: { name: 'Anthropic', color: '#d97757' },
  google: { name: 'Google', color: '#4285f4' },
  deepseek: { name: 'DeepSeek', color: '#4f46e5' },
  mistral: { name: 'Mistral AI', color: '#ff7000' },
  alibaba: { name: 'Alibaba', color: '#ff6a00' },
  moonshotai: { name: 'Kimi (Moonshot)', color: '#6366f1' },
  xai: { name: 'xAI (Grok)', color: '#1d1d1f' },
  minimax: { name: 'MiniMax', color: '#f59e0b' },
  zhipuai: { name: 'Zhipu AI', color: '#3b82f6' },
};

export const getRecommendedModels = (): AIModel[] => {
  return AVAILABLE_MODELS.filter((model) =>
    ['gpt-5', 'claude-sonnet-4-6', 'gemini-2.5-pro', 'deepseek-flash', 'grok-4', 'qwen-max'].includes(model.id),
  );
};

export const getModelById = (id: string): AIModel | undefined => {
  return AVAILABLE_MODELS.find((model) => model.id === id);
};

export const getModelsByProvider = (provider: string): AIModel[] => {
  return AVAILABLE_MODELS.filter((model) => model.provider === provider);
};
