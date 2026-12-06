# Plan: 模型分层（系列 + 官方/第三方）与模型库/渠道完整筛选

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-11-25 |

## 2. 背景

前序 plan `MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN`（REQ-0132/0133）已实现 `provider` 类型放宽 + `GET /providers` 去重清单 + 两页面「外部渠道」展示与可搜索筛选。但该实现把 `provider` 当扁平维度，缺少产品语义分层：

1. 缺少**模型系列（family）**：`kimi-k3` 来自 `moonshotai`/`adzuki`/`inco` 等时无法按「Kimi」这条模型线聚合。
2. 缺少**官方 / 第三方提供商**分类：当前筛选把 226 个 provider 平铺，官方与第三方混在一起。
3. 缺少**内部渠道 / 接入**维度：无法只筛「我们已接入的模型」或按内部渠道名称筛。

产品定义见 `docs/product/MODEL_CHANNEL.md`，技术设计见 `docs/technical/MODEL_DATA_SYNC_AND_FILTERING.MD`。

## 3. 目标

1. 数据驱动：`app/data/model-families.json`（模型系列）+ `app/data/model-providers.json`（官方/第三方扁平数组）。
2. 后端：`registry` 新增 `family` 字段（同步计算写入）；`GET /families`、增强 `GET /providers`（带 type/友好名）、`searchModels` 支持 `family/providerType/accessed/internalChannelId`。
3. 前端模型管理页：四筛选 —— 接入开关（默认已接入）+ 模型系列（单选）+ 内部渠道 + 渠道（官方/第三方分组）。
4. 前端渠道编辑模型管理：两步 —— 模型系列 → 渠道（官方+第三方）。

## 4. 执行步骤

1. [ ] 数据文件：`app/data/model-families.json`、`app/data/model-providers.json`（扁平数组，`type: official|third-party`）
2. [ ] 后端 taxonomy 加载器 `model-taxonomy.ts`（仿 official-presets 路径解析）+ 契约 `ProviderKind` + schema/contracts 加 `family`
3. [ ] 后端 `syncCatalogToRegistry` 计算并写入 `family`
4. [ ] 后端 `listFamilies()` + 增强 `listProviders()`（type/友好名）+ `searchModels` 新参数（family/providerType/accessed/internalChannelId）+ controller
5. [ ] 前端 `modelService` + 类型 `family` + 渠道选择组件支持官方/第三方分组
6. [ ] 前端 `Models.tsx` 四筛选 + `Providers.tsx` ModelMultiSelect 两步筛选
7. [ ] 验证（backend tsc/lint + frontend tsc/build）+ 提交

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0134 | 模型分层后端（family + 官方/第三方 + 接入/内部渠道筛选接口） | [链接](../requirement/REQ-0134_MODEL_TAXONOMY_BACKEND.md) | done |
| REQ-0135 | 模型分层前端（模型管理页四筛选 + 渠道编辑两步筛选） | [链接](../requirement/REQ-0135_MODEL_TAXONOMY_FRONTEND.md) | done |

## 6. 关键影响点

- **后端**：`schemas/model-registry.schema.ts`、`libs/contracts/src/model.types.ts`、`modules/models/model-taxonomy.ts`（新）、`model-management.service.ts`、`model-management.controller.ts`、`model-pricing.service.ts`（无需改）
- **前端**：`types/index.ts`、`services/modelService.ts`、`components/ui/ExternalChannelSelect.tsx`（分组）、`pages/Models.tsx`、`pages/Providers.tsx`
- **数据文件**：`app/data/model-families.json`、`app/data/model-providers.json`（新增，已提交跟踪）
- **数据库**：`agent_model_registry` 新增 `family` 字段（索引，同步回填，无迁移脚本）
- **API**：新增 `GET /api/model-management/families`；增强 `GET /api/model-management/providers`、`GET /api/model-management/search`

## 7. 风险与依赖

- `family` 子串匹配顺序敏感，`matchers` 需产品侧维护权威列表（`gpt-` vs `o1/o3/o4` 等）。
- 官方清单需明确维护，否则未登记的官方变体（如 `alibaba-cn`）会误判为第三方。
- `accessed` 每次查询 `distinct('supportedModels')`，渠道为配置类实体、数量少，可接受。
- 依赖 REQ-0132 的 `provider` 类型放宽 + `GET /providers` 基础。

## 8. 备注

- 产品文档与 `ENUMS_AND_STATES.md` §13 已同步落盘本轮确认的定义。
- 技术文档 `docs/technical/MODEL_DATA_SYNC_AND_FILTERING.MD` 统一承载「同步 + 分类 + 筛选」。
