# Plan: 模型 id 归一化 + 外部渠道白名单

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0283 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-bd149c94-ad6e-47b7-a5bd-a67a10f7f96a |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-30 |

## 2. 背景

模型库（`agent_model_registry`）的 `id` 是「外部渠道(provider) + 上游模型名(model)」拼接出的唯一键，目前存在两条写入路径、口径不一致：

| 来源 | 代码 | 效果 |
|---|---|---|
| models.dev 同步 `buildModelId` | `replace(/[^a-z0-9]+/g,'-')` | `grok-4.5` → `grok-4-5`，用 `-` 连接 provider/model |
| bootstrap `stepModelsInit` | 仅 `toLowerCase()` | 保留 `.` `/`，如 `kilo/nvidia-nemotron-3.5-content-safety` 类混写 |

`-` 不是可靠分隔符（provider/model 本身可含 `-`），且两处归一化不一致会导致同一上游模型出现两种 id，影响按 id 精确匹配/去重。

同时，models.dev 全量同步了 200+ 外部渠道，日常维护时认知成本高，需要一套「外部渠道白名单」把系统默认维护范围收敛到主流渠道。

## 3. 目标

1. 模型 id 格式统一为 `{外部渠道}/{上游模型名}`（`/` 分隔，provider/model 各自 slug 归一化），两条写入路径口径完全一致。
2. 渠道管理页（添加/编辑）中，支持模型的「已选 / 筛选列表」及「连通性测试」统一只显示「模型名 + 模型 id」，不再显示外部渠道（渠道已在 id 中体现）。
3. 新增「模型外部渠道白名单」：seed 提供默认白名单、bootstrap 时导入 DB、模型管理页默认只展示白名单渠道模型，并提供「设置外部白名单」抽屉按需增减。

## 4. 执行步骤

1. [ ] 后端：抽取共享 `buildModelId(provider, model)`，规则 `slug(provider)/slug(model)`（`slug = lowercase + [^a-z0-9]+→'-' + 去首尾 '-'`）；`model-management.service.ts` 与 `stepModelsInit` 统一复用；`syncCatalogToRegistry` 将 `id` 写入 `$set` 实现持续自归一化。
2. [ ] 存量数据迁移：由用户在数据库手动完成（本 plan 不交付迁移脚本），代码侧保证「新写入 + 后续同步」口径一致。
3. [ ] 前端 `Providers.tsx`：`ModelMultiSelect` 已选/候选列表、连通性测试下拉统一展示「模型名 + 模型 id」，移除外部渠道展示。
4. [ ] 后端：新增 `model_provider_whitelist` 集合 + seed 默认白名单 + bootstrap `$setOnInsert` 导入 + `GET/PUT /model-management/provider-whitelist` + `searchModels` 增加 `whitelistedOnly` 过滤。
5. [ ] 前端 `Models.tsx`：新增「设置外部白名单」按钮 + 右侧抽屉（复用 `Sheet`）勾选白名单渠道；模型列表新增「仅看白名单渠道」开关（默认开）。
6. [ ] 校验：后端 `lint` + `typecheck`；前端 `build`；跑相关单测。
7. [ ] 文档落盘：更新 feature 追溯表、technical `MODEL_DATA_SYNC_AND_FILTERING.MD`。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0190 | 模型 id 格式统一（`{provider}/{model}` + 两处写入口径一致） | [链接](../requirement/REQ-0190_MODEL_ID_FORMAT_UNIFY.md) | draft |
| REQ-0191 | 渠道管理页支持模型展示统一（模型名 + 模型 id） | [链接](../requirement/REQ-0191_PROVIDER_MODEL_DISPLAY_UNIFY.md) | draft |
| REQ-0192 | 模型外部渠道白名单后端（schema + seed + bootstrap + API + 过滤） | [链接](../requirement/REQ-0192_PROVIDER_WHITELIST_BACKEND.md) | draft |
| REQ-0193 | 模型管理页外部白名单 UI（按钮 + 抽屉 + 默认开关） | [链接](../requirement/REQ-0193_PROVIDER_WHITELIST_UI.md) | draft |

## 6. 关键影响点

- **后端**：`model-management.service.ts`、`bootstrap-steps.ts`、`model-taxonomy.ts`（或新增 util）、新增 whitelist schema/API。
- **前端**：`Providers.tsx`、`Models.tsx`、`services/modelService.ts`、`types/index.ts`。
- **数据库**：新增集合 `model_provider_whitelist`；`agent_model_registry.id` 存量值需手动迁移；`providers.supportedModels` / `agents.model.id` / `system_bootstrap.defaultModelId` / 路由 `tiers[].modelId` 等引用需同步手动迁移。
- **API**：新增 `GET/PUT /model-management/provider-whitelist`；`GET /model-management/search` 新增 `whitelistedOnly` 参数。
- **文档**：`docs/feature/AGENT_MODEL_CHANNEL.md`、`docs/technical/MODEL_DATA_SYNC_AND_FILTERING.MD`。

## 7. 风险与依赖

- **风险 1（最高）**：id 格式变更破坏存量引用（`supportedModels` / `agents.model.id` / `defaultModelId` / 路由 tier）。用户选择手动迁移，需在迁移后验证引用一致性。
- **风险 2**：`searchModels` 被渠道编辑页等复用，`whitelistedOnly` 必须默认 `false`，仅模型管理页默认开启，避免误伤其它调用方。
- **依赖**：默认白名单内容已确认 = 12 official + 9 主流第三方（openrouter / siliconflow / togetherai / novita-ai / amazon-bedrock / azure / github-copilot / huggingface / nvidia）。

## 8. 备注

- 默认白名单见 `app/data/seed/models/provider-whitelist.json`（seed），可通过「设置外部白名单」抽屉调整。
