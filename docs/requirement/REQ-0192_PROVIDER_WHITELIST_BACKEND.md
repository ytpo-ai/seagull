# Requirement: REQ-0192 模型外部渠道白名单（后端）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0192 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_ID_WHITELIST_PLAN](../plan/MODEL_CHANNEL_ID_WHITELIST_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-bd149c94-ad6e-47b7-a5bd-a67a10f7f96a |
| 状态 | draft |
| 创建日期 | 2026-11-30 |
| 最后更新 | 2026-11-30 |

## 2. 需求描述

### 2.1 背景

models.dev 全量同步 200+ 外部渠道，日常维护时认知成本高。需要一套「模型外部渠道白名单」，把系统模型列表默认维护范围收敛到主流渠道，过滤小众渠道。

### 2.2 目标

- 新增「模型外部渠道白名单」数据模型与默认 seed。
- bootstrap 时导入默认白名单（首次播种，不覆盖用户后续修改）。
- 提供白名单读取/写入 API。
- 模型搜索接口支持按白名单过滤。

### 2.3 验收条件

- [ ] 新增 schema `model_provider_whitelist`（集合名），单条配置文档，字段 `providers: string[]`。
- [ ] seed 新增 `app/data/seed/models/provider-whitelist.json`，默认 = 12 official + 9 主流第三方。
- [ ] `stepModelsInit` 内 `$setOnInsert` 导入默认白名单（幂等，不覆盖用户修改）。
- [ ] 新增 `GET /model-management/provider-whitelist` 返回 `{ providers: string[] }`。
- [ ] 新增 `PUT /model-management/provider-whitelist`，body `{ providers: string[] }`，校验并去重/归一化后保存。
- [ ] `GET /model-management/search` 新增 `whitelistedOnly` 参数（默认 `false`）：`true` 时 `provider ∈ 白名单`。

## 3. 技术方案摘要

- 新建 `apps/agents/src/schemas/model-provider-whitelist.schema.ts`，并注册到 `ModelModule` 的 `MongooseModule.forFeature`。
- `ModelManagementService` 注入 whitelist model，提供 `getProviderWhitelist()` / `setProviderWhitelist(providers)`；`searchModels` 增加 `whitelistedOnly` 分支。
- `model-management.controller.ts` 增加两个端点；`search` 解析 `whitelistedOnly`。
- 默认白名单内容（provider 键，对齐 `model-providers.json`）：
  - official：openai、anthropic、google、deepseek、mistral、alibaba-cn、alibaba-token-plan-cn、moonshotai、xai、minimax、zhipuai、volcengine
  - 主流第三方：openrouter、siliconflow、togetherai、novita-ai、amazon-bedrock、azure、github-copilot、huggingface、nvidia

### 影响范围

- **后端**：`model-management.service.ts`、`model-management.controller.ts`、`model.module.ts`、新增 schema、`bootstrap-steps.ts`。
- **前端**：无（由 REQ-0193 消费）。
- **数据库**：新增集合 `model_provider_whitelist`。
- **API**：新增 `GET/PUT /model-management/provider-whitelist`；`search` 新增参数。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0192_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `whitelistedOnly` 默认 `false`，避免影响渠道编辑页 `ModelMultiSelect` 等其它调用方。
- 白名单为空时视为「不限」还是「全隐藏」，实现时约定：空数组 = 不展示任何渠道模型（与「仅看白名单」语义一致）；需要兜底时由前端决定是否关闭开关。
