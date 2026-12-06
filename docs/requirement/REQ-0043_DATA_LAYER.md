# Requirement: REQ-0043_DATA_LAYER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-001 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN](../plan/MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-12 |
| 最后更新 | 2026-11-12 |

## 2. 需求描述

### 2.1 背景

当前 Seagull 的"渠道"概念仅作为 `AIModel.provider` 字符串字段存在，没有独立实体。需要引入 Provider（渠道）实体和演进 Model 实体以支持渠道化管理。

### 2.2 目标

1. 新建 Provider schema（`providers` collection），包含加密 Key 存储
2. 演进 Model schema（`agent_model_registry` collection），用于统一模型管理
3. 定义官方预设数据（openai/anthropic/deepseek/qwen 等）
4. 编写种子脚本，一键初始化系统预设渠道和模型

### 2.3 验收条件

- [ ] `providers` collection 的 Mongoose schema 定义完成，包含所有必要字段
- [ ] `agent_model_registry` schema 演进完成，新增 `category`/`capabilities`/`contextLength`/`maxOutputLength`/`status` 等字段
- [ ] 官方预设定义文件 `official-presets.ts` 完成，覆盖 10+ 厂商 + 60+ 模型
- [ ] API Key 使用 AES-256-GCM 加密存储（与现有 `EncryptionUtil` 方案一致）
- [ ] Provider 和 Model 的 NestJS module 骨架搭建（基本 CRUD 不要求在此步完成）

## 3. 技术方案摘要

### Provider Schema (`providers`)

```typescript
{
  name: string;                    // 渠道名称，team 内唯一
  type: ProviderType;              // 'openai-compatible' | 'anthropic' | 'gemini'
  authType: AuthType;              // 'api-key'（初期只支持 api-key）
  baseUrl: string;                 // 上游 API 地址
  apiKeyCiphertext: string;        // AES-256-GCM 加密
  apiKeyHint: string;              // 脱敏显示，如 "sk-***xxxx"
  status: ProviderStatus;          // 'active' | 'disabled'
  presetKey?: string;              // 标记来源，如 'openai', 'deepseek', null=自定义
  supportedModels: string[];       // 支持的模型 modelId 列表
  createdAt: Date;
  updatedAt: Date;
}
```

### Model Schema 演进（在现有 `agent_model_registry` 基础上扩展）

```typescript
// 新增/变更字段：
category: string;              // 替代原 provider 的分类含义: 'openai' | 'anthropic' | ...
capabilities?: string[];       // 'chat' | 'code' | 'reasoning' | 'vision' | ...
contextLength?: number;        // 上下文窗口长度
maxOutputLength?: number;      // 最大输出 tokens
status: ModelStatus;           // 'active' | 'disabled'
// 保留原有字段：id, name, description, model, maxTokens, temperature, topP, cost, reasoning
```

### 官方预设层

参考 team-llm-gateway 的 `official-presets.ts` 设计：
- 每个预设包含：`key`, `label`, `category`, `formats[]`, `models[]`
- 支持的厂商：openai, anthropic, gemini, deepseek, moonshot, qwen, zhipu, minimax, grok, mistral, doubao, alibaba-token-plan

### 加密方案

复用现有 `EncryptionUtil`（AES-256-GCM + scrypt + base64 格式 `iv:authTag:encrypted`）：
- Provider.apiKeyCiphertext：存储加密后的 Key
- Provider.apiKeyHint：解密 Key 后取前缀 3 + `***` + 后缀 4

### 影响范围

- **后端**：`apps/agents/src/schemas/provider.schema.ts`（新建）、`apps/agents/src/schemas/model-registry.schema.ts`（演进）、`apps/agents/src/modules/providers/`（新建模块骨架）、`apps/agents/src/modules/models/official-presets.ts`（新建）
- **前端**：无（本步仅后端数据层）
- **数据库**：新增 `providers` collection；`agent_model_registry` 新增字段
- **API**：无（本步不涉及接口）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0043_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- Provider name 需要唯一性约束（MongoDB unique index）
- 加密的 ENCRYPTION_KEY 环境变量必须已配置
- 模型 ID 字段（`modelId`）与现有 `id` 字段关系需明确：`modelId` 作为对外标识，`id` 保持向后兼容
