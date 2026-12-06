# Requirement: REQ-0190 模型 id 格式统一

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0190 |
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

模型库 `agent_model_registry.id` 存在两条写入路径，归一化口径不一致：

- models.dev 同步 `buildModelId`：`provider.replace(/[^a-z0-9]+/g,'-')` + `model.toLowerCase().replace(/[^a-z0-9]+/g,'-')`，`-` 连接。
- bootstrap `stepModelsInit`：仅 `toLowerCase()`，不替换 `.` `/`。

`-` 不是可靠分隔符，且口径不一致导致同一上游模型可能有两种 id，影响按 id 精确匹配/去重。

### 2.2 目标

- 模型 id 格式统一为 `{外部渠道}/{上游模型名}`（`/` 分隔）。
- `stepModelsInit` 的 id 生成与 `buildModelId` 完全一致（共享同一纯函数）。
- `syncCatalogToRegistry` 持续写入 `id`，保证后续同步自归一化。

### 2.3 验收条件

- [ ] 提供共享 `buildModelId(provider, model)` 纯函数，规则：`slug(provider)/slug(model)`，`slug = String(s).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'')`。
- [ ] `model-management.service.ts` 的 `buildModelId` 改为调用共享函数，返回 `provider/model`。
- [ ] `bootstrap-steps.ts` 的 `stepModelsInit` 改用共享函数生成 id（去重逻辑同步适配新格式）。
- [ ] `syncCatalogToRegistry` 在 upsert 时把 `id` 写入 `$set`（而非仅 `$setOnInsert`），保证存量 models.dev 模型下次同步归一化。
- [ ] 示例：`xai + grok-4.5` → `xai/grok-4-5`；`kilo + nvidia/nemotron-3.5-content-safety` → `kilo/nvidia-nemotron-3-5-content-safety`。

## 3. 技术方案摘要

- 将 id 生成抽成共享纯函数（放 `model-taxonomy.ts`，或新建 `model-id.util.ts`），供 Nest 服务与 bootstrap 脚本复用。
- `syncCatalogToRegistry` 的 `updateOne.update.$set` 增加 `id: this.buildModelId(provider, model)`。
- 存量数据（`agent_model_registry.id` 及其在 `providers.supportedModels` / `agents.model.id` / `system_bootstrap.defaultModelId` / 路由 `tiers[].modelId` 的引用）由用户**手动迁移**，本需求不交付迁移脚本。

### 影响范围

- **后端**：`model-management.service.ts`、`bootstrap-steps.ts`、`model-taxonomy.ts`（或新增 util）。
- **前端**：无。
- **数据库**：`agent_model_registry.id` 存量值（手动迁移）。
- **API**：无新增。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0190_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- id 迁移需与 `supportedModels` 等引用同步，迁移后建议验证渠道/Agent 的模型引用仍可解析。
