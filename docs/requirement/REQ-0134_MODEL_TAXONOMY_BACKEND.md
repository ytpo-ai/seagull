# Requirement: REQ-0134_MODEL_TAXONOMY_BACKEND

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0134 |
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

模型库已全量同步 models.dev（8572 模型 / 226 provider），但缺少「模型系列（family）」与「官方/第三方提供商」的产品语义，无法按系列聚合、按提供商分类、按「内部渠道已接入」筛选。产品定义见 `docs/product/MODEL_CHANNEL.md`，技术设计见 `docs/technical/MODEL_DATA_SYNC_AND_FILTERING.MD`。

### 2.2 目标

1. 数据文件：`app/data/model-families.json`（模型系列）+ `app/data/model-providers.json`（官方/第三方，扁平数组 `type` 分类）。
2. 后端 taxonomy 加载器 + 契约类型 `ProviderKind` + `ModelRegistry.family` 字段。
3. `syncCatalogToRegistry` 计算并写入 `family`。
4. `GET /model-management/families`、增强 `GET /model-management/providers`（type/友好名）、`searchModels` 支持 `family/providerType/accessed/internalChannelId`。

### 2.3 验收条件

- [ ] `app/data/model-families.json`、`model-providers.json` 已创建（provider 为扁平数组，`type: "official" | "third-party"`）
- [ ] `ModelRegistry` schema 新增 `family`（trim + index），`AIModel`/`IModelRegistry` 新增 `family?: string`，契约新增 `ProviderKind`
- [ ] `model-taxonomy.ts` 提供 `resolveFamily / resolveProviderKind / resolveProviderName` + 加载器（兼容 cwd=app/backend 与仓库根）
- [ ] `syncCatalogToRegistry` 的 `$set` 写入 `family`（未命中归 `other`）
- [ ] `GET /api/model-management/families` 返回系列清单
- [ ] `GET /api/model-management/providers` 返回 `{ provider, name?, type, count }`
- [ ] `GET /api/model-management/search` 支持 `family`、`providerType`、`accessed`、`internalChannelId` 参数且组合过滤正确
- [ ] 后端 typecheck/lint 通过

## 3. 技术方案摘要

- 加载器仿 `official-presets.ts`（`readFileSync` + 多路径候选）。
- `family` 匹配：`model` 字段小写子串，按 `matchers` 顺序首个命中；未命中 `other`。
- `providerType` 过滤：内存用 `MODEL_PROVIDERS` 求出 official/third-party 的 provider key 集合，`query.provider = { $in: keys }`。
- `accessed/internalChannelId`：`ModelManagementService` 注入 `Provider` 模型；`accessed` → `providerModel.distinct('supportedModels', { apiKeyCiphertext: { $ne: '' } })`；`internalChannelId` → 该渠道 `supportedModels`；转 `query.id = { $in: ids }`。

### 影响范围

- **后端**：`schemas/model-registry.schema.ts`、`libs/contracts/src/model.types.ts`、`modules/models/model-taxonomy.ts`（新）、`model-management.service.ts`、`model-management.controller.ts`
- **前端**：无
- **数据库**：`agent_model_registry` 新增 `family` 字段（同步回填，无迁移）
- **API**：新增 `GET /model-management/families`；增强 `providers`、`search`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0134_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0132 的 `provider` 类型放宽与 `GET /providers` 基础。
