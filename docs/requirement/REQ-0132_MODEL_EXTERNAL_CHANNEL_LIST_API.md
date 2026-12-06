# Requirement: REQ-0132_MODEL_EXTERNAL_CHANNEL_LIST_API

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0132 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN](../plan/MODEL_CHANNEL_EXTERNAL_CHANNEL_FILTER_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-9cf7fb13-b4a0-4cb0-a71d-bad8b4cca4bb |
| 状态 | done |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

模型库全量同步 models.dev 后，`agent_model_registry.provider` 字段承载「外部渠道」（models.dev 供应商键），共 226 家、任意字符串。但 `libs/contracts/src/model.types.ts` 中 `AIModel.provider` 被写死为 11 个联合字面量，与实际数据不符（`model-management.service.ts` 的 `toAIModel` 用 `as AIModel['provider']` 强转掩盖）。

前端筛选需要一份「全量外部渠道」清单（去重 + 数量 + 友好名），当前后端无对应接口（`GET /model-management/categories` 仅返回硬编码 `MODEL_CATEGORIES` 的 10 个头部渠道）。

### 2.2 目标

1. `AIModel.provider` 类型由窄 union 放宽为 `string`（向后兼容）。
2. 新增 `GET /model-management/providers` 接口：返回去重的外部渠道清单，每个渠道含 `provider`（key）、`count`（模型数量）、`name`（友好名，头部渠道有值，其余为空/回退 key）。

### 2.3 验收条件

- [ ] `libs/contracts/src/model.types.ts` 中 `AIModel.provider` 为 `string`，`toAIModel` 等强转处不再需要 `as AIModel['provider']`（或保留但无类型错误）
- [ ] `GET /api/model-management/providers` 返回形如 `[{ provider, name?, count }]`，覆盖 registry 中全部去重渠道，按 `provider` 升序
- [ ] 接口返回数量与 `agent_model_registry` 实际去重 provider 一致（当前约 226）
- [ ] 头部渠道（openai/anthropic/google/deepseek/mistral/alibaba/moonshotai/xai/minimax/zhipuai 等）返回友好名，其余返回原始 key
- [ ] 后端 typecheck/lint 通过

## 3. 技术方案摘要

- `ModelManagementService.listProviders()`：用 `modelRegistryModel.aggregate([{ $group: { _id: '$provider', count: { $sum: 1 } } }, { $sort: { _id: 1 } }])` 聚合去重；再叠加友好名映射（复用 `MODEL_CATEGORIES` + official-presets 的 `provider→label`）。
- `ModelManagementController` 暴露 `GET /model-management/providers`。
- 类型放宽：`model.types.ts` 的 `AIModel.provider` 联合字面量 → `string`；同步排查 `model-management.service.ts` 中 `as AIModel['provider']` 强转。

### 影响范围

- **后端**：`libs/contracts/src/model.types.ts`、`apps/agents/src/modules/models/model-management.service.ts`、`model-management.controller.ts`
- **前端**：无
- **数据库**：无
- **API**：新增 `GET /api/model-management/providers`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0132_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 友好名映射的头部渠道与 `MODEL_CATEGORIES` / official-presets 保持一致，避免重复维护一份映射。
