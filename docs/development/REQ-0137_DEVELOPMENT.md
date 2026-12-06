# Development: REQ-0137_MODEL_PAGE_UI_OPTIMIZATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0137](../requirement/REQ-0137_MODEL_PAGE_UI_OPTIMIZATION.md) |
| 所属 Feature | [Model Channel（模型接入渠道与模型库）](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_UI_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_UI_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

- 模型管理页筛选区重构为单行 `flex flex-wrap`：**搜索框前置**（`w-56`），随后为「仅看已接入 / 模型系列 / 内部渠道 / 渠道」。
- 「渠道」筛选由 `w-52` 加宽到 `w-64`，官方/第三方渠道名 + 原始 key + 数量可完整展示。
- 修复下拉被覆盖：`SearchableSelect` 的 `Combobox.Options` 层级 `z-20 → z-50`；同时移除筛选行与搜索框上带 `transform` 的 `fadeIn` 动画（`both` 填充态残留 `translateY(0)` 会产生层叠上下文，导致后续 DOM 盖住下拉）。
- 模型卡片右上角「提供商」徽标删除（卡片内「外部渠道」字段已足够，消除冗余）。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `components/ui/SearchableSelect.tsx` | 下拉 `Combobox.Options` 层级 `z-20 → z-50` |
| `pages/Models.tsx` | 筛选区单行重构（搜索框前置 + 渠道加宽 + 去 transform 动画）；卡片 Header 删除提供商徽标 |

### 后端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 前端 `tsc --noEmit` 通过（0 错误）
- [x] 前端 `npm run build`（tsc + vite build）通过

## 5. 踩坑记录

- **`getModelProviders` 变参后直接作为 `useQuery` 的 `queryFn` 会与 react-query v3 签名冲突**：本 REQ 后端给 `getModelProviders` 增加了可选 `family` 参数，导致 `useQuery('model-providers', modelService.getModelProviders)` 报 `TS2769`（react-query 会把 QueryFunctionContext 当第一个参数传入）。修复方式：改为箭头函数 `useQuery('model-providers', () => modelService.getModelProviders())`。
- **transform 动画产生层叠上下文**：`animate-[fadeIn_..._both]` 的 `both` 填充态会保留 `translateY(0)`，仍算 transform，形成新层叠上下文；下拉的 `z-index` 无法越过后续兄弟元素。移除该 transform 动画后，配合 `z-50` 才彻底解决覆盖。

## 6. 关联 Fix

无。
