# Development: REQ-0134_MODEL_TAXONOMY_BACKEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0134](../requirement/REQ-0134_MODEL_TAXONOMY_BACKEND.md) |
| 所属 Feature | [Agent BOT Management](../feature/AGENT_BOT.md) |
| 所属 Plan | [MODEL_CHANNEL_MODEL_TAXONOMY_PLAN](../plan/MODEL_CHANNEL_MODEL_TAXONOMY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-25 |
| 状态 | 已完成 |

## 2. 实现摘要

在 REQ-0132 基础上补齐模型分层语义（模型系列 + 官方/第三方提供商 + 接入/内部渠道）：

- 新增数据文件 `app/data/model-families.json`（11 个模型系列，`matchers` 子串匹配）与 `app/data/model-providers.json`（官方/第三方扁平数组，`type` 分类）；同步 `.gitignore` 白名单这两个源配置文件。
- `ModelRegistry` 新增 `family` 字段（索引），`syncCatalogToRegistry` 时按 `resolveFamily(model)` 计算写入（未命中归 `other`）。
- 新增 `model-taxonomy.ts` 加载器：仿 `official-presets.ts` 的多路径解析（兼容 cwd=app/backend 与仓库根），提供 `MODEL_FAMILIES`/`MODEL_PROVIDERS` 常量与 `resolveFamily/resolveProviderKind/resolveProviderName` 工具函数。
- 契约新增 `ProviderKind = 'official' | 'third-party'`；`AIModel`/`IModelRegistry` 新增 `family?: string`。
- `listProviders()` 增强：每个渠道附带 `type`（官方/第三方）与友好名（`model-providers.json` 优先、`MODEL_CATEGORIES` 兜底）。
- 新增 `listFamilies()` 与 `GET /model-management/families`。
- `searchModels()` 新增 `family/providerType/accessed/internalChannelId` 参数；`providerType` 用 `MODEL_PROVIDERS` 求 official/third-party key 集合转 `$in`；`accessed`/`internalChannelId` 通过注入 `Provider` 集合计算 `supportedModels` 并集，转 `query.id = { $in }`。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/data/model-families.json`（新增） | 模型系列清单（id/name/officialProvider/matchers） |
| `app/data/model-providers.json`（新增） | 官方/第三方提供商（key/name/type） |
| `libs/contracts/src/model.types.ts` | 新增 `ProviderKind`、`AIModel.family`、`IModelRegistry.family` |
| `schemas/model-registry.schema.ts` | 新增 `family` 字段（trim + index） |
| `modules/models/model-taxonomy.ts`（新增） | 分类数据加载器 + `resolveFamily/resolveProviderKind/resolveProviderName` |
| `modules/models/model-management.service.ts` | sync 写 family；listProviders 带 type/友好名；listFamilies；searchModels 新参数 + resolveAccessIds；toAIModel 映射 family；注入 Provider 模型 |
| `modules/models/model-management.controller.ts` | `GET /families`；searchModels 新增 query 参数 |

### 前端

无。

### 数据库 / Schema

`agent_model_registry` 新增 `family` 字段（无迁移脚本，启动/周期同步 upsert 自动回填存量 models.dev 模型）。

## 4. 验证结果

- [x] 后端 `tsc --noEmit` 通过（0 错误）
- [x] 后端 `eslint`（改动文件）通过（0 error / 0 warning）
- [x] 前端 `tsc --noEmit` / `vite build` 通过（联调验证接口契约）

## 5. 踩坑记录

- **`.gitignore` 的 `app/data/*` 规则**：默认忽略 `app/data/` 下所有文件，仅白名单 `official-presets.json`；新增的 `model-families.json`/`model-providers.json` 需显式追加 `!app/data/…` 才能纳入版本控制（否则 `git status` 不显示）。
- **`$sort` 字面量类型**：mongoose `aggregate` 的 `$sort: { _id: 1 }` 会触发 `@typescript-eslint/prefer-as-const`（`1 as 1`），改用 `1 as const` 同时满足 TS 与 lint。
- **`distinct('supportedModels')` 语义**：对数组字段 `distinct` 会跨文档扁平去重，可直接得到「全部渠道已接入模型 id 并集」，无需手动展开数组。

## 6. 关联 Fix

无。
