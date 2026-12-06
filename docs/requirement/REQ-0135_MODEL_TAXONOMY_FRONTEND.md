# Requirement: REQ-0135_MODEL_TAXONOMY_FRONTEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0135 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_MODEL_TAXONOMY_PLAN](../plan/MODEL_CHANNEL_MODEL_TAXONOMY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-25 |

## 2. 需求描述

### 2.1 背景

模型管理页（`Models.tsx`）当前渠道筛选是扁平可搜索下拉，缺少「接入开关 / 模型系列 / 内部渠道 / 官方+第三方」四个维度；渠道编辑（`Providers.tsx` 的 `ModelMultiSelect`）也缺少「模型系列 → 渠道」两步筛选。依赖 REQ-0134 的后端接口。

### 2.2 目标

1. 模型管理页四筛选：接入开关（默认开，只看已接入）+ 模型系列（单选）+ 内部渠道（单选）+ 渠道（官方/第三方分组）。
2. 渠道编辑模型管理两步筛选：模型系列 → 渠道（官方+第三方）。
3. 前端类型 `AIModel.family` + `modelService.getModelFamilies/getModelProviders` 扩展。

### 2.3 验收条件

- [ ] `types/index.ts` 中 `AIModel` 新增 `family?: string`
- [ ] `modelService.searchModels` 支持 `family/providerType/accessed/internalChannelId` 参数
- [ ] `modelService.getModelFamilies()`、`getModelProviders()`（返回 `type`）封装新接口
- [ ] 模型管理页：接入开关默认「已接入」、模型系列单选、内部渠道单选、渠道（官方/第三方分组）四控件可用且组合筛选正确
- [ ] 渠道编辑 `ModelMultiSelect`：先模型系列后渠道两步筛选，候选行展示 family/provider/type
- [ ] 前端 tsc/build 通过

## 3. 技术方案摘要

- 渠道选择组件 `ExternalChannelSelect` 扩展支持「官方/第三方」分组展示（`type` 字段）；新增系列/内部渠道筛选（复用同款可搜索下拉，或抽通用组件）。
- `Models.tsx` 筛选区改造为 4 控件，参数经 `searchModels` 透传。
- `ModelMultiSelect` 增加 `familyFilter` 状态 + 系列下拉，与现有渠道下拉组成两步。

### 影响范围

- **后端**：无
- **前端**：`types/index.ts`、`services/modelService.ts`、`components/ui/ExternalChannelSelect.tsx`、`pages/Models.tsx`、`pages/Providers.tsx`
- **数据库**：无
- **API**：消费 `GET /model-management/families`、增强后的 `providers`/`search`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0135_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0134 的后端接口。
- 内部渠道列表复用 `providerService.list()`（渠道管理已有接口）。
