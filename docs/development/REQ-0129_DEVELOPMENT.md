# Development: REQ-0129_PROTOCOL_UI_DEPLOY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0129](../requirement/REQ-0129_PROTOCOL_UI_DEPLOY.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-24 |
| 状态 | 已完成 |

> 说明：本次开发以 REQ-0129「渠道多协议」为起点，实际交付范围**在验收条件之上扩展**到「模型库全量同步 + 废弃标记 + bot 提示」「模型选择器/管理页服务端分页」「官方渠道 JSON 化 + 模型跟随最新」。相关提交见 §3 末尾。

## 2. 实现摘要

### 2.1 渠道多协议 endpoints + 预设默认协议（REQ-0129 核心）

- `Provider` 从「单 `type`+`baseUrl`」演进为「多协议 `endpoints: Record<WireProtocol, { baseUrl }>`」。
- 官方预设补齐各渠道「协议 → 各自 baseUrl」：OpenAI/Mistral/Doubao 补 `openai-responses`，DeepSeek/Kimi/GLM/MiniMax/Qwen/Doubao 补 `anthropic-messages`（Anthropic 端点带独立 `/anthropic` 等后缀）。
- 前端 `Providers.tsx`：列表「支持协议」列；`EndpointsEditor` 改为「协议卡片 + 添加协议弹窗」；`window.confirm` → `ConfirmDialog`；预设创建展示「将开通的协议端点」。

### 2.2 官方渠道模型清单校正（数据准确性）

- 按 models.dev 官方数据校正过时模型：DeepSeek（`deepseek-chat/reasoner`→`flash/v4-pro`）、Qwen（→`qwen4-max` 旗舰）、Kimi（→`k3.1-pro`）、Mistral（→`-latest` 别名）、GLM（→`5.3`）、Doubao（→版本化 ID）、MiniMax（→`M3`）。
- 新增调研文档 `docs/technical/PROVIDER_WIRE_PROTOCOL_SUPPORT.MD`（协议矩阵 + 模型类别 + 价格机制）。

### 2.3 模型库全量同步 models.dev + 废弃标记 + bot 提示

- `ModelPricingService` 从「只缓存价格」升级为「缓存 models.dev 全量字段（name/context/output/modalities/reasoning/**status**/release_date/cost）」。
- `ModelManagementService.syncCatalogToRegistry`：全量 upsert 进 `agent_model_registry`（~8.5k 模型），据 `status` 标 `deprecated`，派生 capabilities，同步价格；启动 + 定时（60min）+ 手动 `POST /model-management/sync`。
- `GET /model-management/deprecated` + 前端 `BasicInfoTab` 对「bot 使用废弃模型」给出警告。

### 2.4 模型选择器/管理页服务端分页搜索排序

- 后端 `searchModels`（关键词/提供商/废弃/分页/排序）+ `getModelsByIds`（批量回显）。
- 前端：渠道 `ModelMultiSelect` 服务端搜索 + 分页加载；agent 模型下拉限流（搜索 + 前 100 条）；`Models.tsx` 模型管理页服务端分页（24/页）。

### 2.5 官方渠道 JSON 化 + 模型跟随最新

- 官方预设从 TS 硬编码迁移到 `app/data/official-presets.json`（含 `provider` models.dev 键 + `modelIds` 精选白名单）。
- `official-presets.ts` 改为 JSON 加载器；渠道模型按 `provider` 从模型库解析「非废弃」模型，跟随最新。
- `GET /providers/:id/resolve-models` + 渠道编辑抽屉「同步最新模型」按钮。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `pages/Providers.tsx` | 多协议 Endpoints 编辑器（协议卡片 + 添加协议弹窗）、支持协议列、ConfirmDialog、预设协议展示、ModelMultiSelect 服务端搜索、同步最新模型按钮 |
| `pages/Models.tsx` | 模型管理页服务端分页/搜索/排序 |
| `components/agent-detail/BasicInfoTab.tsx` | bot 废弃模型警告 |
| `components/agents/CreateAgentModal.tsx` / `EditAgentModal.tsx` | 模型下拉限流 + 搜索 |
| `services/modelService.ts` / `providerService.ts` | `searchModels`/`getModelsByIds`/`getDeprecatedModels`/`resolveModels` |
| `types/index.ts` | `WireProtocol`、`Provider.endpoints`、`OfficialPreset.provider/modelIds` |

### 后端

| 文件 | 改动说明 |
|------|----------|
| `libs/contracts/src/model.types.ts` | `WireProtocol`/`ProviderEndpoints`/`endpointsFromProviderTypes`/`OfficialPreset.provider/modelIds` |
| `modules/providers/official-presets.ts` | 改为 JSON 加载器（`app/data/official-presets.json`） |
| `modules/providers/providers.service.ts` | `endpoints` 支持 + `getNonDeprecatedModelsByProvider` |
| `modules/providers/providers.controller.ts` | `/presets` 返回 endpoints/provider/modelIds；`from-preset` 用 `preset.endpoints`；`resolve-models` 端点 |
| `modules/models/model-pricing.service.ts` | 缓存 models.dev 全量字段 + `listCatalog` |
| `modules/models/model-management.service.ts` | `syncCatalogToRegistry` + `searchModels` + `getModelsByIds` + `getDeprecatedModels` |
| `modules/models/model-management.controller.ts` | `POST /sync`、`GET /search`、`GET /by-ids`、`GET /deprecated` |
| `schemas/model-registry.schema.ts` | `source`/`releaseDate` 字段 |
| `schemas/provider.schema.ts` | `endpoints` 字段 |
| `scripts/seed/provider-seed.ts` | 只创建渠道文档（模型导入交给 models.dev 同步） |

### 数据库 / Schema

- `providers`：新增 `endpoints`（协议 → baseUrl map）。
- `agent_model_registry`：新增 `source`/`releaseDate`；从 ~90 条全量同步为 ~8.5k 条（含 `deprecated` 标记）。

### 数据文件

| 文件 | 说明 |
|------|------|
| `app/data/official-presets.json` | 12 个官方渠道预设（连接配置 + provider + modelIds），data 驱动 |
| `docs/technical/PROVIDER_WIRE_PROTOCOL_SUPPORT.MD` | 协议支持矩阵 + 模型类别 + 价格机制调研 |

### 提交记录

| Commit | 内容 |
|--------|------|
| `3cf037c` | 渠道多协议 endpoints + 预设默认协议 + 编辑抽屉交互 |
| `2489b5e` | 官方渠道模型列表过时修正 |
| `16448c2` | 千问旗舰更新为 qwen4-max |
| `ecfe4c4` | 按 models.dev 价格缓存校正模型清单 |
| `699da3a` | 模型库全量同步 models.dev + 废弃标记 |
| `57f5c76` | bot 使用废弃模型提示 |
| `a0f6ecb` | 模型选择器服务端分页/搜索 |
| `b97d24d` | agent 模型选择器下拉限流 + 搜索 |
| `6e1b73f` | 模型管理页服务端分页/搜索/排序 |
| `f109c4a` | 官方渠道预设 JSON 化 + 模型跟随最新 |

## 4. 验证结果

- [x] 后端 `tsc --noEmit` 通过（0 错误）
- [x] 前端 `tsc --noEmit` 通过（0 错误）
- [x] 前端 `vite build` 通过
- [x] `app/data/official-presets.json` JSON 校验通过（12 渠道，provider/modelIds 映射正确）

## 5. 踩坑记录

- **`data/` 目录被 `.gitignore` 忽略**：官方预设 JSON 放 `app/data/` 后需在 `.gitignore` 加 `!app/data/official-presets.json` 放行（`data/` 原用于缓存）。
- **模型 id 不一致（历史遗留）**：旧预设模型用短 id（`deepseek-flash`），模型库目录同步用长 id（`deepseek-deepseek-flash`）。「同步最新模型」可将存量渠道刷新为当前一致 id。
- **`ModelPricingService` 与 `ProvidersController` 循环依赖**：渠道控制器需解析模型库，改为在 `ProvidersService` 内复用已注入的 `modelRegistryModel`，避免注入 `ModelManagementService` 造成模块循环。
- **`headlessui` v1.7 `Dialog` 必须显式传 `open`**：自建「添加协议」弹窗若不包在 `Transition` 内会抛「missing open prop」，需 `open={true}`。
- **Mongoose 排序对象类型**：动态 `sort` 字段需显式标注 `Record<string, 1 | -1>`，否则 `sort()` 入参类型报错。

## 6. 关联 Fix

无。
