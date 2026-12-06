# Requirement: REQ-0152_DELETE_LEGACY_PROVIDER_CODE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0152 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [LEGACY_LLM_PROVIDER_CLEANUP](../plan/LEGACY_LLM_PROVIDER_CLEANUP_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb1c7070-286c-4b6e-b18e-0f9d72d59880 |
| 状态 | in-progress |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

REQ-0151 完成后，旧 Provider 回退路径不可达，可安全删除 V1 Provider 与 `AIV2Provider` 及遗留 `/models` 调试端点。

### 2.2 目标

彻底删除旧 LLM 接入代码与遗留调试端点，消除 `@deprecated` 残留。

### 2.3 验收条件

- [ ] `libs/models/src/aiv2-provider.ts` 与 `libs/models/src/v1/*` 删除，`index.ts` 不再导出旧 Provider。
- [ ] `model.service.ts` 不再 import `@libs/models` 的旧 Provider，也不含旧注册表/旧方法。
- [ ] `model.controller.ts` 删除，`model.module.ts` 移除 `ModelController`。
- [ ] 前端 `modelService.chat` / `modelService.registerModel` 死代码删除。
- [ ] `grep` 无 `AIV2Provider / BaseAIProvider / OpenAIProvider / AnthropicProvider / GoogleAIProvider` 代码引用残留（历史文档除外）。
- [ ] `pnpm run lint` + `pnpm run typecheck` 通过。

## 3. 技术方案摘要

1. 删除 `libs/models/src/aiv2-provider.ts`、`libs/models/src/v1/base-provider.ts`、`openai-provider.ts`、`anthropic-provider.ts`、`google-provider.ts`，清空 `index.ts`。
2. `model.service.ts` 移除对 `@libs/models` 的 import 及旧 Provider 相关代码（见 REQ-0151 步骤 4）。
3. 删除 `model.controller.ts`，在 `model.module.ts` 移除 import 与 controller 注册。
4. 前端 `app/frontend/src/services/modelService.ts` 删除 `chat`、`registerModel` 两个方法。

### 影响范围

- **后端**：`libs/models/src/*`、`apps/agents/src/modules/models/model.controller.ts`、`model.module.ts`、`model.service.ts`。
- **前端**：`app/frontend/src/services/modelService.ts`。
- **数据库**：无。
- **API**：下线 `/models` 相关端点（`GET /models`、`GET /models/debug/status`、`POST /models/:modelId/chat|test|register`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0152_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 网关 `gateway-proxy.service.ts` 中 `/api/models` 路由可保留（无前端调用则不再命中），也可随后清理，不在本次强制范围。
