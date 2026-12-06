# Development: REQ-0132_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0132_DEVELOPMENT |
| 关联 Requirement | [REQ-0132](../requirement/REQ-0132_MODEL_EXTERNAL_CHANNEL_LIST_API.md) |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN](../plan/MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-9cf7fb13-b4a0-4cb0-a71d-bad8b4cca4bb |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

模型库全量同步 models.dev 后，`agent_model_registry.provider`（外部渠道）为任意字符串（226 家），但契约 `AIModel.provider` 被写死为 11 个联合字面量，且前端无全量外部渠道清单可筛选。本次后端改动：

- 将 `AIModel.provider` 由窄 union 放宽为 `string`，消除类型与实际数据的不一致（原 `toAIModel` 用 `as AIModel['provider']` 强转掩盖）。
- 新增 `ModelManagementService.listProviders()`：用 MongoDB `aggregate` 对 `provider` 字段 `$group` 去重计数，并叠加 `MODEL_CATEGORIES` 头部渠道友好名。
- `ModelManagementController` 暴露 `GET /model-management/providers`，返回 `{ provider, name?, count }` 清单，供前端可搜索筛选。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `libs/contracts/src/model.types.ts` | `AIModel.provider` 由 11 个联合字面量 → `string`，补注释「外部渠道（models.dev 供应商键）」 |
| `modules/models/model-management.service.ts` | 新增 `listProviders()`：`aggregate([{ $group: { _id: '$provider', count: { $sum: 1 } } }, { $sort: { _id: 1 as const } }])`，再叠加 `MODEL_CATEGORIES[provider]?.name` 友好名 |
| `modules/models/model-management.controller.ts` | 新增 `@Get('providers') listProviders()` |

### 前端

无。

### 数据库 / Schema

无集合/Schema 变更（`provider` 字段已存在且为任意字符串）。

## 4. 验证结果

- [x] 后端 `tsc --noEmit` 通过（0 错误）
- [x] 后端 `eslint`（改动文件）通过（0 error / 0 warning）

## 5. 踩坑记录

- **`$sort` 字面量类型**：mongoose `aggregate` 的 `$sort: { _id: 1 }` 字面量会触发 `@typescript-eslint/prefer-as-const`，需写 `1 as const` 同时满足 TS 与 lint。
- **友好名映射**：`MODEL_CATEGORIES` 的 key 与 models.dev 规范化后的 `provider` 一致（`normalizeProvider` 已把 `kimi/moonshot`→`moonshotai`、`zhipu/zai`→`zhipuai`），因此可直接索引取友好名，无需额外映射表。

## 6. 关联 Fix

无。
