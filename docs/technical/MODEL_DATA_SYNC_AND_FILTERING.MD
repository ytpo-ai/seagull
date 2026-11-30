# 模型数据同步与筛选技术设计

> 关联产品文档：`docs/product/MODEL_CHANNEL.md` · 需求：REQ-0132/0133（已实现）+ REQ-0134/0135（本轮）
> 范围：模型目录同步、模型系列(family)与提供商(官方/第三方)分类、模型库筛选（接入开关/系列/内部渠道/渠道）

## 1. 数据流总览

```
models.dev/api.json
   │  启动拉取 + 每小时刷新（ModelPricingService）
   ▼
data/cache/models-pricing.json（运行时缓存，gitignore）
   │  flattenCatalog → ModelCatalogEntry[]（provider/model/name/cost/...）
   ▼
ModelManagementService.syncCatalogToRegistry()
   │  upsert 到 agent_model_registry，计算 family、deprecated、capabilities 等
   ▼
agent_model_registry（MongoDB）
   │  searchModels()（分页/搜索/筛选）
   ▼
前端 模型管理页 / 渠道编辑模型管理
```

## 2. 分类数据文件（app/data/，已提交跟踪）

### 2.1 `app/data/model-families.json`（模型系列）

扁平数组，每个 family 一条：

```json
[
  {
    "id": "kimi",
    "name": "Kimi",
    "officialProvider": "moonshotai",
    "matchers": ["kimi", "moonshot"]
  }
]
```

| 字段 | 说明 |
|---|---|
| `id` | 系列稳定 slug（写入 `registry.family`） |
| `name` | 展示名 |
| `officialProvider` | 官方提供商 key（models.dev provider 键） |
| `matchers` | 对 `model` 字段（小写）子串匹配，顺序首个命中即归属 |

**判定规则**：同步时对每个模型按 `matchers` 顺序做 `model.includes(matcher)`，首个命中 → 该 family；未命中 → `family = 'other'`。

### 2.2 `app/data/model-providers.json`（提供商：官方/第三方）

扁平数组，`type` 分类：

```json
[
  { "key": "openai",     "name": "OpenAI",          "type": "official" },
  { "key": "moonshotai", "name": "Moonshot (Kimi)", "type": "official" },
  { "key": "adzuki",     "name": "Adzuki",          "type": "third-party" }
]
```

| 字段 | 说明 |
|---|---|
| `key` | models.dev provider 键（= `registry.provider`） |
| `name` | 友好名（官方必填；第三方可选，未登记的第三方回退原始 key） |
| `type` | `official` / `third-party` |

**分类规则**：在 `official` 列表中 → 官方；否则一律默认**第三方**（无需枚举全部 226 家）。`third-party` 列表仅用于提供常用第三方的友好名。

## 3. Schema / DTO

### 3.1 `ModelRegistry`（新增字段）

```typescript
// app/backend/apps/agents/src/schemas/model-registry.schema.ts
@Prop({ trim: true, index: true })
family?: string;   // 模型系列（kimi/qwen/gpt/.../other），models.dev 同步时计算
```

### 3.2 `AIModel` / `IModelRegistry`（contracts）

```typescript
// libs/contracts/src/model.types.ts
export type ProviderKind = 'official' | 'third-party';

export interface AIModel {
  // ...
  provider: string;      // 外部渠道（models.dev provider 键），已放宽为 string
  family?: string;       // 模型系列（新增）
}
```

### 3.3 分类加载器（`model-taxonomy.ts`）

仿 `official-presets.ts` 的路径解析（兼容 cwd=app/backend 与仓库根），启动时同步 `readFileSync` 加载两个 JSON：

```typescript
export interface ModelFamily { id: string; name: string; officialProvider?: string; matchers: string[]; }
export interface ModelProviderMeta { key: string; name?: string; type: ProviderKind; }

export const MODEL_FAMILIES: ModelFamily[] = loadModelFamilies();
export const MODEL_PROVIDERS: ModelProviderMeta[] = loadModelProviders();

export function resolveFamily(model: string): string;      // 按 matchers 匹配
export function resolveProviderKind(key: string): ProviderKind;  // official 否则 third-party
export function resolveProviderName(key: string): string | undefined; // 友好名
```

## 4. 同步写入 family

`ModelManagementService.syncCatalogToRegistry()` 的 `setFields` 增加：

```typescript
family: resolveFamily(model),
```

- 存量 models.dev 模型在下次启动/周期同步时自动回填 `family`（upsert `$set`）。
- 自定义/seed 模型不写 `family`（保持 undefined，或前端按 `other` 处理）。

## 5. 查询 / 筛选接口

### 5.1 `GET /model-management/families`

返回系列清单（含官方提供商关联）：

```json
[{ "id": "kimi", "name": "Kimi", "officialProvider": "moonshotai" }]
```

### 5.2 `GET /model-management/providers`（增强）

在 REQ-0132 基础上增加 `type` 与来自 `model-providers.json` 的友好名：

```json
[{ "provider": "adzuki", "name": "Adzuki", "type": "third-party", "count": 42 }]
```

实现：聚合去重 `provider` + `count`，再叠加 `resolveProviderKind` / `resolveProviderName`（`MODEL_CATEGORIES` 仅作兜底，不再作为权威来源）。

### 5.3 `GET /model-management/search`（增强参数）

| 参数 | 类型 | 语义 |
|---|---|---|
| `family` | string | 模型系列精确匹配 |
| `providerType` | `official` \| `third-party` | 提供商分类（对 `provider` 做 `$in` official/third-party key 集合） |
| `accessed` | boolean | `true` 时仅返回「已接入」模型（id ∈ 用户添加渠道 supportedModels 并集） |
| `internalChannelId` | string | 仅返回指定内部渠道 supportedModels 内的模型 |

实现要点：
- `providerType`：先在内存用 `MODEL_PROVIDERS` 过滤出 official/third-party 的 key 集合，再 `query.provider = { $in: keys }`。
- `accessed` / `internalChannelId`：注入 `Provider` 集合（`@InjectModel(Provider.name)`），`accessed` 取 `providerModel.distinct('supportedModels', { apiKeyCiphertext: { $ne: '' } })` 的并集；`internalChannelId` 取该渠道 `supportedModels`；两者转 `query.id = { $in: ids }`。
- 多条件用 `$and` 组合；`family` 直接 `query.family = family`。

### 5.4 内部渠道列表

复用现有 `GET /providers`（用户添加渠道列表），前端拿 `id` + `name` 做「内部渠道」筛选下拉。

## 6. 前端数据契约

- `AIModel.family?: string`
- `modelService.getModelFamilies(): Promise<ModelFamily[]>`
- `modelService.getModelProviders(): Promise<{ provider; name?; type: ProviderKind; count }[]>`
- `modelService.searchModels()` 扩展参数：`family` / `providerType` / `accessed` / `internalChannelId`

## 7. 前端筛选结构

### 7.1 模型管理页（Models.tsx）

| 控件 | 数据源 | 参数 |
|---|---|---|
| 接入开关（默认开） | 无 | `accessed` |
| 模型系列（单选） | `families` | `family` |
| 内部渠道（单选） | `GET /providers` | `internalChannelId` |
| 渠道（官方+第三方分组，单选） | `providers` | `provider`（或 `providerType`） |

### 7.2 渠道编辑模型管理（ModelMultiSelect）

两步筛选：先「模型系列」缩范围 → 再「渠道（官方+第三方）」精确定位；候选行展示 `family` / `provider` / `type`。

## 8. 风险与约束

- `family` 匹配是子串匹配，`matchers` 顺序敏感（如 `gpt-` 与 `o1/o3/o4`），需产品侧维护权威列表。
- 226 个 provider 的分类默认第三方，官方清单需明确维护（避免误分类）。
- `accessed` 每次查询需 `distinct('supportedModels')`，渠道数少（配置类实体）可接受；后续渠道量大可缓存。
- 数据文件是「已提交跟踪」的 curated 配置，修改需走产品确认（数据驱动，改 JSON 无需改代码）。

## 9. 模型 id 与外部渠道白名单（REQ-0190~0193）

### 9.1 模型 id 格式

- 统一为 `{provider}/{model}`，`/` 分隔；provider/model 各自做 slug 归一化：`lowercase + [^a-z0-9]+ → '-' + 去首尾 '-'`。
- 共享纯函数 `buildModelId(provider, model)` / `slugify(value)`（`model-taxonomy.ts`），models.dev 同步、bootstrap `stepModelsInit`、手动新增模型三处统一复用。
- `syncCatalogToRegistry` 将 `id` 写入 `$set`，每次同步自归一化存量 models.dev 模型 id。

### 9.2 外部渠道白名单

- 集合 `model_provider_whitelist`（单条配置文档，`key='default'`，`providers: string[]`）。
- seed：`app/data/seed/models/provider-whitelist.json`（默认 12 official + 9 主流第三方）。
- bootstrap `stepModelsInit` 用 `$setOnInsert` 首次播种，不覆盖用户后续修改。
- API：`GET/PUT /model-management/provider-whitelist`。
- `GET /model-management/search` 新增 `whitelistedOnly`（默认 false）：`true` 时 `provider ∈ 白名单`（与 provider/providerType 过滤用 `$and` 组合）。
- 前端模型管理页默认开启「仅看白名单渠道」，并提供「设置外部白名单」抽屉。

