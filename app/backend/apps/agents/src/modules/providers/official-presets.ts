import { OfficialPreset, PresetModel, ModelCapability } from '@libs/contracts';

// ============================================================
// 官方预设模型列表 — 按厂商分组
// ============================================================
// 使用说明：
//   1. 每个 preset 代表一个可一键开通的厂商渠道
//   2. formats 表示支持的协议类型（决定使用的 Adapter）
//   3. models 定义该渠道支持的模型列表（导入 agent_model_registry）
// ============================================================

/** 构建预设模型（简化参数） */
function M(
  id: string,
  name: string,
  model: string,
  opts: {
    maxTokens?: number;
    temperature?: number;
    topP?: number;
    capabilities?: ModelCapability[];
    contextLength?: number;
    maxOutputLength?: number;
    cost?: PresetModel['cost'];
    reasoning?: PresetModel['reasoning'];
  } = {},
): PresetModel {
  return {
    id,
    name,
    model,
    maxTokens: opts.maxTokens,
    temperature: opts.temperature,
    topP: opts.topP,
    capabilities: opts.capabilities || ['chat'],
    contextLength: opts.contextLength,
    maxOutputLength: opts.maxOutputLength,
    cost: opts.cost,
    reasoning: opts.reasoning,
  };
}

// ============================================================
// OpenAI
// ============================================================
const openaiModels: PresetModel[] = [
  // GPT-5.x flagship
  M('gpt-5.4-pro', 'GPT-5.4 Pro', 'gpt-5.4-pro', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'reasoning', 'vision'] }),
  M('gpt-5.4', 'GPT-5.4', 'gpt-5.4', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
  M('gpt-5.4-mini', 'GPT-5.4 Mini', 'gpt-5.4-mini', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code'] }),
  M('gpt-5.4-nano', 'GPT-5.4 Nano', 'gpt-5.4-nano', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code'] }),
  M('gpt-5.2-pro', 'GPT-5.2 Pro', 'gpt-5.2-pro', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'reasoning', 'vision'] }),
  M('gpt-5.2', 'GPT-5.2', 'gpt-5.2', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
  M('gpt-5-pro', 'GPT-5 Pro', 'gpt-5-pro', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'reasoning'] }),
  M('gpt-5', 'GPT-5', 'gpt-5', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code'] }),
  M('gpt-5-mini', 'GPT-5 Mini', 'gpt-5-mini', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat', 'code'] }),
  M('gpt-5-nano', 'GPT-5 Nano', 'gpt-5-nano', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['chat'] }),
  // Codex (code-focused)
  M('gpt-5.3-codex', 'GPT-5.3 Codex', 'gpt-5.3-codex', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('gpt-5.3-codex-spark', 'GPT-5.3 Codex Spark', 'gpt-5.3-codex-spark', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('gpt-5.2-codex', 'GPT-5.2 Codex', 'gpt-5.2-codex', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('gpt-5.1-codex', 'GPT-5.1 Codex', 'gpt-5.1-codex', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('gpt-5.1-codex-mini', 'GPT-5.1 Codex Mini', 'gpt-5.1-codex-mini', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('gpt-5-codex', 'GPT-5 Codex', 'gpt-5-codex', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('codex-mini-latest', 'Codex Mini', 'codex-mini-latest', { maxTokens: 32768, contextLength: 200000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  // GPT-4.x
  M('gpt-4.1', 'GPT-4.1', 'gpt-4.1', { maxTokens: 32768, contextLength: 1000000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
  M('gpt-4.1-mini', 'GPT-4.1 Mini', 'gpt-4.1-mini', { maxTokens: 32768, contextLength: 1000000, maxOutputLength: 32768, capabilities: ['chat', 'code'] }),
  M('gpt-4.1-nano', 'GPT-4.1 Nano', 'gpt-4.1-nano', { maxTokens: 32768, contextLength: 1000000, maxOutputLength: 32768, capabilities: ['chat', 'code'] }),
  M('gpt-4o', 'GPT-4o', 'gpt-4o', { maxTokens: 4096, contextLength: 128000, maxOutputLength: 16384, capabilities: ['chat', 'code', 'vision'] }),
  M('gpt-4o-mini', 'GPT-4o Mini', 'gpt-4o-mini', { maxTokens: 4096, contextLength: 128000, maxOutputLength: 16384, capabilities: ['chat', 'code'] }),
  M('gpt-4', 'GPT-4', 'gpt-4', { maxTokens: 8192, contextLength: 8192, maxOutputLength: 8192, capabilities: ['chat', 'code'] }),
  M('gpt-3.5-turbo', 'GPT-3.5 Turbo', 'gpt-3.5-turbo', { maxTokens: 4096, contextLength: 16385, maxOutputLength: 4096, capabilities: ['chat', 'code'] }),
  // o-series reasoning
  M('o3-pro', 'o3 Pro', 'o3-pro', { maxTokens: 32768, temperature: 1, contextLength: 200000, capabilities: ['reasoning', 'chat', 'code'] }),
  M('o3', 'o3', 'o3', { maxTokens: 32768, temperature: 1, contextLength: 200000, capabilities: ['reasoning', 'chat', 'code'] }),
  M('o3-mini', 'o3 Mini', 'o3-mini', { maxTokens: 65536, temperature: 1, contextLength: 200000, capabilities: ['reasoning', 'chat', 'code'] }),
  M('o4-mini', 'o4 Mini', 'o4-mini', { maxTokens: 65536, temperature: 1, contextLength: 200000, capabilities: ['reasoning', 'chat', 'code'] }),
  M('o1-preview', 'o1 Preview', 'o1-preview', { maxTokens: 32768, temperature: 1, contextLength: 200000, capabilities: ['reasoning', 'chat', 'code'] }),
  M('o1-mini', 'o1 Mini', 'o1-mini', { maxTokens: 65536, temperature: 1, contextLength: 200000, capabilities: ['reasoning', 'chat', 'code'] }),
];

// ============================================================
// Anthropic
// ============================================================
const anthropicModels: PresetModel[] = [
  M('claude-opus-4-6', 'Claude Opus 4.6', 'claude-opus-4-6', { maxTokens: 128000, contextLength: 200000, maxOutputLength: 128000, capabilities: ['chat', 'code', 'vision'] }),
  M('claude-sonnet-4-6', 'Claude Sonnet 4.6', 'claude-sonnet-4-6', { maxTokens: 64000, contextLength: 200000, maxOutputLength: 64000, capabilities: ['chat', 'code', 'vision'] }),
  M('claude-opus-4-5', 'Claude Opus 4.5', 'claude-opus-4-5', { maxTokens: 64000, contextLength: 200000, maxOutputLength: 64000, capabilities: ['chat', 'code', 'vision'] }),
  M('claude-sonnet-4-5', 'Claude Sonnet 4.5', 'claude-sonnet-4-5', { maxTokens: 64000, contextLength: 200000, maxOutputLength: 64000, capabilities: ['chat', 'code', 'vision'] }),
  M('claude-haiku-4-5', 'Claude Haiku 4.5', 'claude-haiku-4-5', { maxTokens: 64000, contextLength: 200000, maxOutputLength: 64000, capabilities: ['chat', 'code'] }),
  M('claude-opus-4-1', 'Claude Opus 4.1', 'claude-opus-4-1', { maxTokens: 128000, contextLength: 200000, maxOutputLength: 128000, capabilities: ['chat', 'code', 'vision'] }),
  M('claude-sonnet-4-0', 'Claude Sonnet 4.0', 'claude-sonnet-4-0', { maxTokens: 64000, contextLength: 200000, maxOutputLength: 64000, capabilities: ['chat', 'code', 'vision'] }),
];

// ============================================================
// Google (Gemini)
// ============================================================
const geminiModels: PresetModel[] = [
  M('gemini-3.1-pro-preview', 'Gemini 3.1 Pro', 'gemini-3.1-pro-preview', { maxTokens: 8192, contextLength: 2000000, maxOutputLength: 65536, capabilities: ['chat', 'code', 'vision'] }),
  M('gemini-3-pro-preview', 'Gemini 3 Pro', 'gemini-3-pro-preview', { maxTokens: 8192, contextLength: 2000000, maxOutputLength: 65536, capabilities: ['chat', 'code', 'vision'] }),
  M('gemini-3-flash-preview', 'Gemini 3 Flash', 'gemini-3-flash-preview', { maxTokens: 8192, contextLength: 1000000, maxOutputLength: 65536, capabilities: ['chat', 'code'] }),
  M('gemini-2.5-pro', 'Gemini 2.5 Pro', 'gemini-2.5-pro', { maxTokens: 8192, contextLength: 2000000, maxOutputLength: 65536, capabilities: ['chat', 'code', 'vision'] }),
  M('gemini-2.5-flash', 'Gemini 2.5 Flash', 'gemini-2.5-flash', { maxTokens: 8192, contextLength: 1000000, maxOutputLength: 65536, capabilities: ['chat', 'code'] }),
  M('gemini-2.0-flash', 'Gemini 2.0 Flash', 'gemini-2.0-flash', { maxTokens: 8192, contextLength: 1000000, maxOutputLength: 65536, capabilities: ['chat', 'code'] }),
  M('gemini-1.5-pro', 'Gemini 1.5 Pro', 'gemini-1.5-pro', { maxTokens: 8192, contextLength: 2000000, maxOutputLength: 8192, capabilities: ['chat', 'code', 'vision'] }),
  M('gemini-1.5-flash', 'Gemini 1.5 Flash', 'gemini-1.5-flash', { maxTokens: 8192, contextLength: 1000000, maxOutputLength: 8192, capabilities: ['chat', 'code'] }),
];

// ============================================================
// DeepSeek
// ============================================================
const deepseekModels: PresetModel[] = [
  M('deepseek-flash', 'DeepSeek Flash', 'deepseek-flash', { maxTokens: 8192, contextLength: 1000000, maxOutputLength: 384000, capabilities: ['chat', 'code', 'reasoning', 'vision'] }),
  M('deepseek-v4-pro', 'DeepSeek V4 Pro', 'deepseek-v4-pro', { maxTokens: 8192, contextLength: 1000000, maxOutputLength: 384000, capabilities: ['reasoning', 'chat', 'code'] }),
];

// ============================================================
// Mistral
// ============================================================
const mistralModels: PresetModel[] = [
  M('mistral-large', 'Mistral Large', 'mistral-large-latest', { maxTokens: 131072, contextLength: 256000, maxOutputLength: 131072, capabilities: ['chat', 'code', 'vision'] }),
  M('mistral-medium', 'Mistral Medium', 'mistral-medium-latest', { maxTokens: 8192, contextLength: 128000, maxOutputLength: 32768, capabilities: ['chat', 'code'] }),
  M('mistral-small', 'Mistral Small', 'mistral-small-latest', { maxTokens: 8192, contextLength: 128000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
  M('codestral', 'Codestral', 'codestral-latest', { maxTokens: 8192, contextLength: 256000, maxOutputLength: 32768, capabilities: ['code'] }),
];

// ============================================================
// Alibaba (Qwen)
// ============================================================
const alibabaModels: PresetModel[] = [
  M('qwen-max', 'Qwen Max', 'qwen-max', { maxTokens: 8192, contextLength: 128000, maxOutputLength: 8192, capabilities: ['chat', 'code'] }),
  M('qwen4-max', 'Qwen4 Max', 'qwen4-max', { maxTokens: 131072, contextLength: 1000000, maxOutputLength: 131072, capabilities: ['chat', 'code', 'vision', 'reasoning'] }),
  M('qwen3.8-max', 'Qwen3.8 Max', 'qwen3.8-max', { maxTokens: 131072, contextLength: 1000000, maxOutputLength: 131072, capabilities: ['chat', 'code', 'vision', 'reasoning'] }),
  M('qwen3.6-plus', 'Qwen3.6 Plus', 'qwen3.6-plus', { maxTokens: 8192, contextLength: 128000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
  M('qwen3.5-plus', 'Qwen3.5 Plus', 'qwen3.5-plus', { maxTokens: 8192, contextLength: 128000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
  M('qwen3-coder-plus', 'Qwen3 Coder Plus', 'qwen3-coder-plus', { maxTokens: 8192, contextLength: 128000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('qwen3-coder-flash', 'Qwen3 Coder Flash', 'qwen3-coder-flash', { maxTokens: 8192, contextLength: 128000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('qwen-plus', 'Qwen Plus', 'qwen-plus', { maxTokens: 8192, contextLength: 128000, maxOutputLength: 8192, capabilities: ['chat', 'code'] }),
  M('qwen-flash', 'Qwen Flash', 'qwen-flash', { maxTokens: 8192, contextLength: 1000000, maxOutputLength: 8192, capabilities: ['chat', 'code'] }),
];

// ============================================================
// Moonshot (Kimi)
// ============================================================
const moonshotModels: PresetModel[] = [
  M('kimi-k3.1-pro', 'Kimi K3.1 Pro', 'kimi-k3.1-pro', { maxTokens: 32768, temperature: 1, topP: 0.95, contextLength: 256000, maxOutputLength: 32768, capabilities: ['reasoning', 'chat', 'code'] }),
  M('kimi-k3', 'Kimi K3', 'kimi-k3', { maxTokens: 32768, temperature: 1, topP: 0.95, contextLength: 256000, maxOutputLength: 32768, capabilities: ['reasoning', 'chat', 'code'] }),
  M('kimi-k2.7-code', 'Kimi K2.7 Code', 'kimi-k2.7-code', { maxTokens: 32768, temperature: 1, topP: 0.95, contextLength: 128000, maxOutputLength: 32768, capabilities: ['code', 'chat'] }),
  M('kimi-k2.6', 'Kimi K2.6', 'kimi-k2.6', { maxTokens: 32768, temperature: 1, topP: 0.95, contextLength: 128000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
];

// ============================================================
// xAI (Grok)
// ============================================================
const xaiModels: PresetModel[] = [
  M('grok-4', 'Grok 4', 'grok-4', { maxTokens: 32768, contextLength: 1000000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
  M('grok-3', 'Grok 3', 'grok-3', { maxTokens: 32768, contextLength: 1000000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
];

// ============================================================
// MiniMax
// ============================================================
const minimaxModels: PresetModel[] = [
  M('minimax-m3', 'MiniMax M3', 'minimax-m3', { maxTokens: 131072, contextLength: 512000, maxOutputLength: 131072, capabilities: ['chat', 'code', 'vision'] }),
];

// ============================================================
// Zhipu AI (GLM)
// ============================================================
const zhipuModels: PresetModel[] = [
  M('glm-5.3', 'GLM-5.3', 'glm-5.3', { maxTokens: 131072, contextLength: 1000000, maxOutputLength: 131072, capabilities: ['chat', 'code', 'vision', 'reasoning'] }),
  M('glm-5.3-flash', 'GLM-5.3 Flash', 'glm-5.3-flash', { maxTokens: 131072, contextLength: 1000000, maxOutputLength: 131072, capabilities: ['chat', 'code', 'vision'] }),
  M('glm-5.3-flashx', 'GLM-5.3 FlashX', 'glm-5.3-flashx', { maxTokens: 131072, contextLength: 1000000, maxOutputLength: 131072, capabilities: ['chat', 'code', 'vision'] }),
];

// ============================================================
// Doubao (ByteDance)
// ============================================================
const doubaoModels: PresetModel[] = [
  M('doubao-seed-2-1-pro-260628', 'Doubao Seed 2.1 Pro', 'doubao-seed-2-1-pro-260628', { maxTokens: 131072, contextLength: 1024000, maxOutputLength: 131072, capabilities: ['chat', 'code', 'vision', 'reasoning'] }),
  M('doubao-seed-2-1-turbo-260628', 'Doubao Seed 2.1 Turbo', 'doubao-seed-2-1-turbo-260628', { maxTokens: 8192, contextLength: 256000, maxOutputLength: 32768, capabilities: ['chat', 'code', 'vision'] }),
  M('doubao-seed-2-0-mini-260428', 'Doubao Seed 2.0 Mini', 'doubao-seed-2-0-mini-260428', { maxTokens: 8192, contextLength: 256000, maxOutputLength: 32768, capabilities: ['chat', 'code'] }),
];

// ============================================================
// Alibaba Token Plan (百炼 token plan)
// ============================================================
const alibabaTokenPlanModels: PresetModel[] = [
  M('qwen3-max-tp', 'Qwen3 Max (Token Plan)', 'qwen3-max', { maxTokens: 8192, contextLength: 30720, maxOutputLength: 8192, capabilities: ['chat', 'code'] }),
  M('qwen3-coder-plus-tp', 'Qwen3 Coder Plus (Token Plan)', 'qwen3-coder-plus', { maxTokens: 8192, contextLength: 30720, maxOutputLength: 8192, capabilities: ['code', 'chat'] }),
  // Note: model ID aliases differ from alibaba because of AlibabaTokenPlanProvider in AIV2Provider
];

// ============================================================
// 官方预设配置表
// ============================================================
export const OFFICIAL_PRESETS: OfficialPreset[] = [
  {
    key: 'openai',
    label: 'OpenAI',
    category: 'openai',
    formats: ['openai-compatible'],
    baseUrl: 'https://api.openai.com/v1',
    endpoints: {
      'openai-responses': { baseUrl: 'https://api.openai.com/v1' },
      'chat-completions': { baseUrl: 'https://api.openai.com/v1' },
    },
    description: 'GPT 系列、o 系列推理模型',
    icon: 'openai',
    models: openaiModels,
  },
  {
    key: 'anthropic',
    label: 'Anthropic',
    category: 'anthropic',
    formats: ['anthropic'],
    baseUrl: 'https://api.anthropic.com',
    endpoints: {
      'anthropic-messages': { baseUrl: 'https://api.anthropic.com' },
    },
    description: 'Claude 系列模型',
    icon: 'anthropic',
    models: anthropicModels,
  },
  {
    key: 'gemini',
    label: 'Google Gemini',
    category: 'google',
    formats: ['gemini'],
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    // native Gemini（generateContent）：无 wire 端点，仅作出站翻译目标
    description: 'Gemini 系列多模态模型',
    icon: 'gemini',
    models: geminiModels,
  },
  {
    key: 'deepseek',
    label: 'DeepSeek',
    category: 'deepseek',
    formats: ['openai-compatible'],
    baseUrl: 'https://api.deepseek.com',
    endpoints: {
      'chat-completions': { baseUrl: 'https://api.deepseek.com' },
      'openai-responses': { baseUrl: 'https://api.deepseek.com' },
      'anthropic-messages': { baseUrl: 'https://api.deepseek.com/anthropic' },
    },
    description: 'DeepSeek Chat / Reasoner',
    icon: 'deepseek',
    models: deepseekModels,
  },
  {
    key: 'mistral',
    label: 'Mistral AI',
    category: 'mistral',
    formats: ['openai-compatible'],
    baseUrl: 'https://api.mistral.ai/v1',
    endpoints: {
      'chat-completions': { baseUrl: 'https://api.mistral.ai/v1' },
      'openai-responses': { baseUrl: 'https://api.mistral.ai/v1' },
    },
    description: 'Mistral / Mixtral 系列',
    icon: 'mistral',
    models: mistralModels,
  },
  {
    key: 'alibaba',
    label: '阿里云百炼 (Qwen)',
    category: 'alibaba',
    formats: ['openai-compatible'],
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    endpoints: {
      'chat-completions': { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
      'anthropic-messages': { baseUrl: 'https://dashscope.aliyuncs.com/apps/anthropic' },
    },
    description: '通义千问 (Qwen) 系列模型',
    icon: 'qwen',
    models: alibabaModels,
  },
  {
    key: 'moonshot',
    label: 'Moonshot (Kimi)',
    category: 'moonshotai',
    formats: ['openai-compatible'],
    baseUrl: 'https://api.moonshot.cn/v1',
    endpoints: {
      'chat-completions': { baseUrl: 'https://api.moonshot.cn/v1' },
      'anthropic-messages': { baseUrl: 'https://api.moonshot.cn/anthropic' },
    },
    description: 'Kimi K2 系列模型',
    icon: 'kimi',
    models: moonshotModels,
  },
  {
    key: 'xai',
    label: 'xAI (Grok)',
    category: 'xai',
    formats: ['openai-compatible'],
    baseUrl: 'https://api.x.ai/v1',
    endpoints: {
      'chat-completions': { baseUrl: 'https://api.x.ai/v1' },
    },
    description: 'Grok 系列模型',
    icon: 'grok',
    models: xaiModels,
  },
  {
    key: 'minimax',
    label: 'MiniMax',
    category: 'minimax',
    formats: ['openai-compatible'],
    baseUrl: 'https://api.minimax.chat/v1',
    endpoints: {
      'chat-completions': { baseUrl: 'https://api.minimax.chat/v1' },
      'anthropic-messages': { baseUrl: 'https://api.minimax.cn/anthropic' },
    },
    description: 'MiniMax M2.5',
    icon: 'minimax',
    models: minimaxModels,
  },
  {
    key: 'zhipu',
    label: '智谱 AI (GLM)',
    category: 'zhipuai',
    formats: ['openai-compatible'],
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    endpoints: {
      'chat-completions': { baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
      'anthropic-messages': { baseUrl: 'https://open.bigmodel.cn/api/anthropic' },
    },
    description: 'GLM 系列模型',
    icon: 'zhipu',
    models: zhipuModels,
  },
  {
    key: 'doubao',
    label: '豆包 (ByteDance)',
    category: 'doubao',
    formats: ['openai-compatible'],
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    endpoints: {
      'chat-completions': { baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
      'openai-responses': { baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
      'anthropic-messages': { baseUrl: 'https://ark.cn-beijing.volces.com/api/compatible' },
    },
    description: '豆包系列模型',
    icon: 'doubao',
    models: doubaoModels,
  },
  {
    key: 'alibaba-token-plan',
    label: '阿里云百炼 (Token Plan)',
    category: 'alibaba-token-plan',
    formats: ['openai-compatible'],
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    endpoints: {
      'chat-completions': { baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1' },
      'anthropic-messages': { baseUrl: 'https://dashscope-intl.aliyuncs.com/apps/anthropic' },
    },
    description: '百炼国际版 Token Plan',
    icon: 'alibaba',
    models: alibabaTokenPlanModels,
  },
];

// ============================================================
// 工具函数
// ============================================================

/** 按 presetKey 查找预设 */
export function getPresetByKey(key: string): OfficialPreset | undefined {
  return OFFICIAL_PRESETS.find((p) => p.key === key);
}

/** 查找预设中的所有模型 ID */
export function getPresetModelIds(presetKey: string): string[] {
  const preset = getPresetByKey(presetKey);
  return preset ? preset.models.map((m) => m.id) : [];
}

/** 根据模型 ID 查找对应的预设模型 */
export function findModelInPresets(modelId: string): { preset: OfficialPreset; model: PresetModel } | null {
  for (const preset of OFFICIAL_PRESETS) {
    const model = preset.models.find((m) => m.id === modelId);
    if (model) return { preset, model };
  }
  return null;
}