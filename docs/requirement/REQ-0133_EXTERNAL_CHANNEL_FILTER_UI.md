# Requirement: REQ-0133_EXTERNAL_CHANNEL_FILTER_UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0133 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN](../plan/MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-9cf7fb13-b4a0-4cb0-a71d-bad8b4cca4bb |
| 状态 | done |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

模型管理页（`Models.tsx`）与渠道管理页（`Providers.tsx`）的 `ModelMultiSelect` 中，渠道筛选均基于硬编码 `MODEL_CATEGORIES`（10 个头部渠道），无法覆盖 models.dev 的 226 个外部渠道；模型卡片/表格的 provider 徽标对未知渠道显示 "Unknown"，外部渠道维度丢失。

### 2.2 目标

1. `AIModel.provider` 前端类型放宽为 `string`。
2. 模型管理页展示「外部渠道」字段（`provider` key，头部渠道显示友好名）。
3. 模型管理页顶部「提供商」筛选改为可搜索下拉，覆盖全部外部渠道。
4. 渠道管理页 `ModelMultiSelect` 按外部渠道可搜索筛选，候选行展示外部渠道。

### 2.3 验收条件

- [ ] `types/index.ts` 中 `AIModel.provider` 为 `string`
- [ ] 模型管理页卡片与表格视图均展示「外部渠道」字段（如 `inco` / `adzuki`），头部渠道显示友好名（如 `Kimi (Moonshot)`）
- [ ] 模型管理页顶部筛选可从 226 个渠道中搜索并选中（如输入 `inco` 后选中筛选）
- [ ] 渠道管理页创建/编辑中的「模型管理」可按外部渠道搜索筛选，候选行展示外部渠道
- [ ] 前端 lint/build 通过

## 3. 技术方案摘要

- `Models.tsx`：新增可搜索渠道筛选组件（Headless UI `Combobox`，数据源 `GET /model-management/providers`）；卡片/表格 provider 徽标改为展示 `provider` key + 友好名（`PROVIDER_CONFIG` 扩展或复用 `providers` 接口返回的 `name`）。
- `Providers.tsx` `ModelMultiSelect`：渠道筛选由 `getModelCategories()` 改为 `getModelProviders()`，同样用可搜索下拉；候选行 `m.provider` 保留并明确为「外部渠道」。
- 新增 `modelService.getModelProviders()` 封装新接口。

### 影响范围

- **后端**：无
- **前端**：`types/index.ts`、`services/modelService.ts`、`pages/Models.tsx`、`pages/Providers.tsx`
- **数据库**：无
- **API**：消费 `GET /api/model-management/providers`（依赖 REQ-0132）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0133_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0132 的 `GET /model-management/providers` 接口。
- 可搜索下拉需防抖 + 限制渲染数量，避免 226 渠道卡顿。
