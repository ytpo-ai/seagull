# Development: REQ-0135_MODEL_TAXONOMY_FRONTEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0135](../requirement/REQ-0135_MODEL_TAXONOMY_FRONTEND.md) |
| 所属 Feature | [Agent BOT Management](../feature/AGENT_BOT.md) |
| 所属 Plan | [MODEL_CHANNEL_MODEL_TAXONOMY_PLAN](../plan/MODEL_CHANNEL_MODEL_TAXONOMY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

消费 REQ-0134 后端接口，落地模型管理页四筛选与渠道编辑两步筛选：

- 前端类型新增 `ProviderKind`、`ModelFamily`、`ModelProviderOption`，`AIModel` 新增 `family?: string`。
- `modelService` 扩展 `searchModels`（`family/providerType/accessed/internalChannelId`）、`getModelProviders()`（带 `type`）、新增 `getModelFamilies()`。
- 新增通用 `SearchableSelect` 组件（Headless UI `Combobox`，支持「全部」选项 + 输入过滤 + `group` 分组展示 + 截断 100 条防卡顿），替代原专用 `ExternalChannelSelect`（已删除）。
- `Models.tsx` 筛选区改为四控件：**仅看已接入**（checkbox，默认开，`accessed`）+ **模型系列**（`family`，单选）+ **内部渠道**（`internalChannelId`，单选，复用 `providerService.list()`）+ **渠道**（官方/第三方分组，`provider`）。
- `Providers.tsx` `ModelMultiSelect` 改为两步筛选：**模型系列 → 渠道**（官方/第三方分组），候选行追加 `family` 徽标。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `types/index.ts` | 新增 `ProviderKind/ModelFamily/ModelProviderOption`，`AIModel.family` |
| `services/modelService.ts` | `searchModels` 新参数；`getModelProviders` 带 type；`getModelFamilies` |
| `components/ui/SearchableSelect.tsx`（新增） | 通用可搜索单选（全部 + 过滤 + 分组） |
| `components/ui/ExternalChannelSelect.tsx`（删除） | 被 SearchableSelect 取代 |
| `pages/Models.tsx` | 四筛选控件 + 查询参数透传 |
| `pages/Providers.tsx` | ModelMultiSelect 两步筛选 + 候选行 family |

### 后端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 前端 `tsc --noEmit` 通过（0 错误）
- [x] 前端 `vite build` 通过（1458 modules）

## 5. 踩坑记录

- **`noUnusedLocals`**：前端 tsconfig 开启 `noUnusedLocals/noUnusedParameters`，删除 `ExternalChannelSelect` 后需同步清理 `Models.tsx` 的 `AdjustmentsHorizontalIcon` 与 `Providers.tsx` 的 `useMemo` 导入，否则 tsc 报未使用。
- **Combobox 分组渲染**：`SearchableSelect` 用「相邻同 `group` 聚成一组 + 组头非可选」的方式实现分组，需保证调用方按「官方 → 第三方」顺序传 options，否则组头会错乱。
- **`displayValue` 回显**：Combobox 选中后输入框用 `displayValue` 反查 label；`value='all'` 时直接回 `allLabel`，避免 undefined。

## 6. 关联 Fix

无。
