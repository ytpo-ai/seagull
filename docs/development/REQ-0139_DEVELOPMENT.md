# Development: REQ-0139_FAMILY_PROVIDER_LINK_AND_COUNT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0139](../requirement/REQ-0139_FAMILY_PROVIDER_LINK_AND_COUNT.md) |
| 所属 Feature | [Model Channel（模型接入渠道与模型库）](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_UI_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_UI_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

- 模型定义（`ModelMultiSelect`）「模型系列 → 模型渠道」**单向联动**：选系列后，渠道下拉按该系列过滤（仅含该系列模型的渠道）；切回「全部系列」恢复全量渠道。联动在创建向导第 3 步与编辑抽屉「支持模型」Tab 均生效。
- 渠道页「已接入模型」计数改为与模型页同口径：复用 `modelService.searchModels({ accessed:true, page:1, pageSize:1 }).total`（有 Key 渠道 `supportedModels` 去重后、且在模型库存在的模型数），替代原先「各渠道 `supportedModels` 长度求和」。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `services/modelService.ts` | `getModelProviders(family?)` 支持按 family 过滤 |
| `pages/Providers.tsx` | `ModelMultiSelect` 渠道下拉按 `familyFilter` 请求并联动重置 `providerFilter`；`Providers` 新增 `accessed-model-count` 查询用于统计卡片 |

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/models/model-management.controller.ts` | `GET /model-management/providers` 增加 `family` 查询参数 |
| `apps/agents/src/modules/models/model-management.service.ts` | `listProviders(family?)` 聚合前按 `family` `$match` |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 前端 `tsc --noEmit` 通过（0 错误）
- [x] 前端 `npm run build` 通过
- [x] 后端 `build:agents` 本次改动文件无报错

## 5. 踩坑记录

- **Mongoose 聚合管道类型**：把聚合阶段抽到 `const pipeline` 变量后，若标注为 `Record<string, any>[]` 会与 `aggregate()` 的 `PipelineStage[]` 严格类型冲突（`TS2769`）。修复：改为 `const pipeline: any[] = []`（与文件内 `ops: any[]` 风格一致）。
- **联动后需重置下游筛选**：选择系列改变 `providerFilter` 时若不清空，旧渠道可能已不在新系列渠道列表内，导致「已选值不在 options 中」的回显异常；故系列 `onChange` 同步 `setProviderFilter('all')`。

## 6. 关联 Fix

无。
