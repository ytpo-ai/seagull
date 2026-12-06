# Model Channel（模型接入渠道与模型库）

> 所属 1 级模块：`agent`
> 2 级功能：`agent/model_channel`

## 1. 功能设计

### 1.1 目标

- 从 models.dev 全量同步模型目录到模型库（`agent_model_registry`），含废弃标记与价格。
- 以「模型系列(family) × 提供商(官方/第三方)」组织模型，支撑按系列/渠道聚合。
- 管理内部渠道（`Provider`）：用户接入官方/第三方提供商的上游端点，并绑定 `supportedModels`。
- 提供模型库筛选（接入开关 / 模型系列 / 内部渠道 / 渠道(官方+第三方分组)）。

### 1.2 核心概念

| 概念 | 定义 | 数据来源 |
|------|------|----------|
| 官方提供商 | 模型第一方厂商 | `app/data/model-providers.json`（`type: official`） |
| 第三方提供商 | 转售/聚合接入上游模型 | `app/data/model-providers.json`（`type: third-party`，未登记默认第三方） |
| 内部渠道 | Seagull「渠道管理」定义的渠道，接官方/第三方上游 | `providers` 集合 |
| 模型系列(family) | 跨提供商识别同一模型线 | `app/data/model-families.json`（`matchers` 子串匹配） |

### 1.3 数据模型

- `agent_model_registry`：模型库（`id/provider/model/family/source/deprecated/capabilities/cost/reasoning/status`）
- `providers`：内部渠道（`name/type/baseUrl/endpoints/apiKeyCiphertext/supportedModels/presetKey/status`）
- `app/data/model-families.json`、`app/data/model-providers.json`：分类源配置（数据驱动）

### 1.4 核心链路

- 同步：models.dev → `ModelPricingService` 缓存 → `syncCatalogToRegistry`（计算 `family`）→ `agent_model_registry`。
- 筛选：`GET /model-management/search`（`family/provider/providerType/accessed/internalChannelId`）。
- 分类接口：`GET /model-management/families`、`GET /model-management/providers`。

## 2. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN](../plan/MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md) | [REQ-0043 数据层](../requirement/REQ-0043_DATA_LAYER.md) | — | — |
| | [REQ-0044 代理层](../requirement/REQ-0044_PROXY_LAYER.md) | — | — |
| | [REQ-0045 服务层](../requirement/REQ-0045_SERVICE_LAYER.md) | — | — |
| | [REQ-0046 API 层](../requirement/REQ-0046_API_LAYER.md) | — | — |
| | [REQ-0047 前端](../requirement/REQ-0047_FRONTEND.md) | — | — |
| | [REQ-0048 清理迁移](../requirement/REQ-0048_CLEANUP.md) | — | — |
| [MODEL_CHANNEL_PROVIDER_MANAGEMENT_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_PROVIDER_MANAGEMENT_OPTIMIZATION_PLAN.md) | [REQ-0049 同一预设多渠道](../requirement/REQ-0049_MULTI_CHANNEL.md) | — | — |
| | [REQ-0050 模型自定义与连通性测试](../requirement/REQ-0050_CUSTOM_MODEL_TEST.md) | — | — |
| | [REQ-0051 编辑抽屉化](../requirement/REQ-0051_EDIT_DRAWER.md) | — | — |
| [MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN](../plan/MODEL_CHANNEL_PROVIDER_UI_COMPLIANCE_PLAN.md) | [REQ-0130 渠道页 UI 合规重构](../requirement/REQ-0130_PROVIDER_UI_COMPLIANCE.md) | [开发记录](../development/REQ-0130_DEVELOPMENT.md) | — |
| | [REQ-0131 渠道列表分页搜索排序](../requirement/REQ-0131_PROVIDER_LIST_PAGING.md) | [开发记录](../development/REQ-0131_DEVELOPMENT.md) | — |
| [MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN](../plan/MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN.md) | [REQ-0132 模型外部渠道列表接口](../requirement/REQ-0132_MODEL_EXTERNAL_CHANNEL_LIST_API.md) | [开发记录](../development/REQ-0132_DEVELOPMENT.md) | — |
| | [REQ-0133 外部渠道筛选与展示 UI](../requirement/REQ-0133_EXTERNAL_CHANNEL_FILTER_UI.md) | [开发记录](../development/REQ-0133_DEVELOPMENT.md) | — |
| [MODEL_CHANNEL_MODEL_TAXONOMY_PLAN](../plan/MODEL_CHANNEL_MODEL_TAXONOMY_PLAN.md) | [REQ-0134 模型分层后端](../requirement/REQ-0134_MODEL_TAXONOMY_BACKEND.md) | [开发记录](../development/REQ-0134_DEVELOPMENT.md) | — |
| | [REQ-0135 模型分层前端](../requirement/REQ-0135_MODEL_TAXONOMY_FRONTEND.md) | [开发记录](../development/REQ-0135_DEVELOPMENT.md) | — |
| [MODEL_CHANNEL_UI_OPTIMIZATION_PLAN](../plan/MODEL_CHANNEL_UI_OPTIMIZATION_PLAN.md) | [REQ-0137 模型管理页 UI 优化](../requirement/REQ-0137_MODEL_PAGE_UI_OPTIMIZATION.md) | [开发记录](../development/REQ-0137_DEVELOPMENT.md) | — |
| | [REQ-0138 渠道创建三步向导与协议编辑重构](../requirement/REQ-0138_PROVIDER_CREATE_WIZARD_PROTOCOL.md) | [开发记录](../development/REQ-0138_DEVELOPMENT.md) | — |
| | [REQ-0139 模型系列渠道联动与已接入计数对齐](../requirement/REQ-0139_FAMILY_PROVIDER_LINK_AND_COUNT.md) | [开发记录](../development/REQ-0139_DEVELOPMENT.md) | — |
| | [REQ-0142 渠道解绑官方预设与模型数展示](../requirement/REQ-0142_PROVIDER_UNBIND_PRESET_AND_MODEL_COUNT.md) | [开发记录](../development/REQ-0142_DEVELOPMENT.md) | — |
| [LEGACY_LLM_PROVIDER_CLEANUP_PLAN](../plan/LEGACY_LLM_PROVIDER_CLEANUP_PLAN.md) | [REQ-0151 旧路径迁移到渠道](../requirement/REQ-0151_LEGACY_PROVIDER_PATH_MIGRATION.md) | [开发记录](../development/REQ-0151_DEVELOPMENT.md) | — |
| | [REQ-0152 删除旧 Provider 代码与遗留端点](../requirement/REQ-0152_DELETE_LEGACY_PROVIDER_CODE.md) | [开发记录](../development/REQ-0152_DEVELOPMENT.md) | — |
| | [REQ-0153 清理 @ai-sdk 依赖与 LLM_PROVIDER_V2 环境变量](../requirement/REQ-0153_CLEANUP_AISDK_DEPS_ENV.md) | [开发记录](../development/REQ-0153_DEVELOPMENT.md) | — |
| [MODEL_CHANNEL_PROVIDER_SUPPORT_MODELS_UI_PLAN](../plan/MODEL_CHANNEL_PROVIDER_SUPPORT_MODELS_UI_PLAN.md) | [REQ-0157 支持模型 Tab 展示与搜索优化](../requirement/REQ-0157_PROVIDER_SUPPORT_MODELS_UI.md) | [开发记录](../development/REQ-0157_DEVELOPMENT.md) | — |
| [MODEL_CHANNEL_ID_WHITELIST_PLAN](../plan/MODEL_CHANNEL_ID_WHITELIST_PLAN.md) | [REQ-0190 模型 id 格式统一](../requirement/REQ-0190_MODEL_ID_FORMAT_UNIFY.md) | [开发记录](../development/REQ-0190_DEVELOPMENT.md) | — |
| | [REQ-0191 渠道管理页支持模型展示统一](../requirement/REQ-0191_PROVIDER_MODEL_DISPLAY_UNIFY.md) | [开发记录](../development/REQ-0191_DEVELOPMENT.md) | — |
| | [REQ-0192 模型外部渠道白名单后端](../requirement/REQ-0192_PROVIDER_WHITELIST_BACKEND.md) | [开发记录](../development/REQ-0192_DEVELOPMENT.md) | — |
| | [REQ-0193 模型管理页外部白名单 UI](../requirement/REQ-0193_PROVIDER_WHITELIST_UI.md) | [开发记录](../development/REQ-0193_DEVELOPMENT.md) | — |

## 3. 相关文档

- 产品文档：`docs/product/MODEL_CHANNEL.md`
- 技术文档：`docs/technical/MODEL_DATA_SYNC_AND_FILTERING.MD`
- 确定性事实：`docs/product/ENUMS_AND_STATES.md` §13
- API 文档：`docs/api/AGENTS_API.md`（模型/渠道相关接口）

## 4. 相关代码文件

### 后端

| 文件 | 功能 |
|------|------|
| `apps/agents/src/schemas/model-registry.schema.ts` | 模型库 Schema（含 `family`） |
| `apps/agents/src/schemas/provider.schema.ts` | 内部渠道 Schema |
| `apps/agents/src/schemas/model-provider-whitelist.schema.ts` | 模型外部渠道白名单 Schema |
| `apps/agents/src/modules/models/model-management.service.ts` | 模型 CRUD/同步/分页筛选/白名单 |
| `apps/agents/src/modules/models/model-management.controller.ts` | 模型管理 API |
| `apps/agents/src/modules/models/model-pricing.service.ts` | models.dev 目录缓存与价格 |
| `apps/agents/src/modules/models/model-taxonomy.ts` | 模型系列/提供商分类加载器 + `buildModelId`/`slugify` |
| `apps/agents/src/modules/providers/providers.service.ts` | 内部渠道 CRUD/连通性测试 |
| `libs/contracts/src/model.types.ts` | `AIModel`/`IModelRegistry`/`ProviderKind` 契约 |
| `app/data/model-families.json`、`app/data/model-providers.json` | 分类源配置 |
| `app/data/seed/models/provider-whitelist.json` | 默认外部渠道白名单（seed） |

### 前端

| 文件 | 功能 |
|------|------|
| `pages/Models.tsx` | 模型管理页（四筛选 + 卡片/表格） |
| `pages/Providers.tsx` | 渠道管理页 + 渠道编辑模型管理（两步筛选） |
| `components/ui/SearchableSelect.tsx` | 通用可搜索单选（分组） |
| `services/modelService.ts` | 模型库 API 封装 |
| `services/providerService.ts` | 内部渠道 API 封装 |
| `types/index.ts` | `AIModel`/`Provider`/`ModelFamily`/`ModelProviderOption` 类型 |
