# Plan: 模型/渠道管理「外部渠道」展示与可搜索筛选

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0258 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-9cf7fb13-b4a0-4cb0-a71d-bad8b4cca4bb |
| 状态 | done |
| 优先级 | medium |
| 创建日期 | 2026-11-25 |

## 2. 背景

模型库已全量同步 models.dev（`data/cache/models-pricing.json`，当前 8572 个模型、226 家 provider），`agent_model_registry` 集合的 `provider` 字段即「外部渠道」（models.dev 供应商键，如 `inco` / `adzuki` / `wally` / `moonshotai` 等）。

同一模型（如 `Kimi K3`，`model=kimi-k3`）会在几十个外部渠道下重复出现（`inco-kimi-k3-fast`、`adzuki-kimi-k3` 等），但当前前端存在三处缺陷：

1. **模型管理页（`Models.tsx`）**：卡片/表格里的 provider 徽标用硬编码 `PROVIDER_CONFIG`（仅 10 个头部渠道）映射，未知渠道一律显示 "Unknown"，外部渠道维度丢失。
2. **模型管理页顶部「提供商」筛选**：数据源是硬编码 `MODEL_CATEGORIES`（仅 10 个头部渠道），无法筛选 `inco` / `adzuki` 等 200+ 渠道。
3. **渠道管理页（`Providers.tsx`）的 `ModelMultiSelect`**：渠道筛选同样用硬编码 categories，无法按外部渠道筛选模型。

同时，前端 `AIModel.provider` 类型被写死为 11 个联合字面量，与 226 个任意字符串实际不符（后端 `toAIModel` 用强转掩盖）。

## 3. 目标

1. 模型管理页展示「外部渠道」字段（`provider` 原始 key，头部渠道显示友好名）。
2. 模型管理页顶部「提供商」筛选改为**可搜索下拉**，覆盖全部外部渠道。
3. 渠道管理页编辑/创建中的「模型管理」支持**按外部渠道可搜索筛选**。
4. `AIModel.provider` 类型放宽为 `string`，消除类型与实际数据的不一致。

## 4. 执行步骤

1. [ ] 放宽类型：后端 `libs/contracts/src/model.types.ts` 与前端 `types/index.ts` 的 `AIModel.provider` 由窄 union 改为 `string`
2. [ ] 后端：`ModelManagementService` 新增 `listProviders()`（聚合去重 `provider` + 数量 + 已知友好名），`ModelManagementController` 暴露 `GET /model-management/providers`
3. [ ] 前端 `Models.tsx`：卡片 + 表格新增「外部渠道」字段展示；顶部「提供商」筛选改为可搜索下拉（Headless UI Combobox，数据源为步骤 2 接口）
4. [ ] 前端 `Providers.tsx` `ModelMultiSelect`：渠道筛选由硬编码 categories 改为按外部渠道可搜索下拉（同一数据源），候选行展示外部渠道
5. [ ] 验证：后端 typecheck/lint、前端 lint/build，手动验证 `inco` / `adzuki` 等渠道筛选与展示

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0132 | 模型外部渠道字段类型放宽 + 列表接口 | [链接](../requirement/REQ-0132_MODEL_EXTERNAL_CHANNEL_LIST_API.md) | done |
| REQ-0133 | 外部渠道展示与可搜索筛选 UI（Models + Providers） | [链接](../requirement/REQ-0133_EXTERNAL_CHANNEL_FILTER_UI.md) | done |

## 6. 关键影响点

- **后端**：`libs/contracts/src/model.types.ts`、`apps/agents/src/modules/models/model-management.service.ts`、`model-management.controller.ts`
- **前端**：`types/index.ts`、`pages/Models.tsx`、`pages/Providers.tsx`
- **数据库**：无集合/Schema 变更（`provider` 字段已存在且为任意字符串）
- **API**：新增 `GET /api/model-management/providers`

## 7. 风险与依赖

- `AIModel.provider` 类型放宽为 `string` 是向后兼容的超集，但需排查是否存在对 `provider` 做窄值分支判断的地方（开发时逐处确认）。
- 226 个渠道数量大：可搜索下拉需防抖 + 限制渲染数量（前 N 条 + 输入过滤）。
- 「外部渠道」友好名仅覆盖头部渠道（复用 `MODEL_CATEGORIES` + official-presets 的 `provider→label` 映射），其余 200+ 渠道展示原始 key。
- 前端开发遵循 `docs/rules/UI.md` 与 `docs/guide/FRONTEND_GUIDELINE.md`；`Models.tsx` 为旧硬编码色值风格，本次仅做增量修改、不做全页重构。

## 8. 备注

- 「外部渠道」与「渠道管理」中的「渠道（Provider，API 端点配置）」是两个概念：本 plan 中的「外部渠道」统一指 models.dev 的 `provider` 字段。
