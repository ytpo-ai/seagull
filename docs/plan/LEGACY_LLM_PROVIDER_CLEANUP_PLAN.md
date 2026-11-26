# Plan: LEGACY_LLM_PROVIDER_CLEANUP

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0269 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-eb1c7070-286c-4b6e-b18e-0f9d72d59880 |
| 状态 | done |
| 优先级 | medium |
| 创建日期 | 2026-11-27 |

## 2. 背景

系统已完成「模型渠道化」改造（`ProxyService + Adapter`，`apps/agents/src/modules/proxy/`），但旧 LLM 连接代码（V1 Provider + `AIV2Provider`）仍完整保留并标注 `@deprecated`，作为「无 `providerId` 时的存量兼容回退路径」仍在运行：

- `.env` 中 `LLM_PROVIDER_V2_ENABLED=true` 且 provider 白名单 `openai`，即 OpenAI 请求当前仍在走 `AIV2Provider` 旧路径。
- `AIV2Provider` 内部依赖 `@ai-sdk/openai` / `@ai-sdk/anthropic` / `@ai-sdk/google`。
- `ModelService.chat/streamingChat` 仍是「有 `providerId` 走渠道、无 `providerId` 回退旧 Provider」的双路径路由。
- `docs/TODO.md` 的 TODO-1 已记录该待清理项，但尚未执行。

本 plan 目标：把剩余旧调用路径全部迁到渠道驱动，随后删除旧 Provider 代码、`@ai-sdk/*` 依赖与 `LLM_PROVIDER_V2_*` 环境变量，消除双路径回退。

## 3. 目标

1. 所有模型调用（含 native 流式首轮、模型测试、diagnosis）统一走渠道驱动，旧路径不可达。
2. 删除 `libs/models` 的 V1 Provider 与 `AIV2Provider`、`ModelService` 旧注册表/旧方法、遗留 `/models` 端点与前端死代码。
3. 清理 `@ai-sdk/*` 依赖、`LLM_PROVIDER_V2_*` 环境变量。
4. 顺带修正渠道路径的多模态（`ContentPart[]`）透传，避免删除 `AIV2Provider` 后图片能力回退。

## 4. 执行步骤

1. [ ] 迁移剩余旧路径到渠道驱动：native 流式首轮透传 `providerId`；模型测试砍掉自定义 Key 分支统一走渠道 Key；`chatViaChannel/streamChatViaChannel` 透传 `ContentPart[]`；删除冗余 `ensureProvider/ensureProviderWithKey` 注册；移除 `chat/streamingChat` 的无 `providerId` 回退分支。
2. [ ] 删除旧 Provider 代码：`libs/models/src/aiv2-provider.ts` + `v1/*`，清理 `index.ts`；删除 `ModelService` 旧注册表与旧方法；删除 `model.controller.ts` 与前端 `modelService.chat/registerModel` 死代码，更新 `model.module.ts`。
3. [ ] 清理依赖与环境变量：`package.json` 移除 `@ai-sdk/*`，`.env/.env.example` 删除 `LLM_PROVIDER_V2_*`。
4. [ ] 验证：`pnpm run lint` + `pnpm run typecheck`，并 `grep` 确认无旧 Provider / `@ai-sdk` / `LLM_PROVIDER_V2` 引用残留（历史文档除外）。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0151 | 剩余旧路径迁移到渠道驱动（含多模态透传与自定义 Key 测试下线） | [链接](../requirement/REQ-0151_LEGACY_PROVIDER_PATH_MIGRATION.md) | done |
| REQ-0152 | 删除旧 Provider 代码与遗留 /models 端点 | [链接](../requirement/REQ-0152_DELETE_LEGACY_PROVIDER_CODE.md) | done |
| REQ-0153 | 清理 @ai-sdk/* 依赖与 LLM_PROVIDER_V2_* 环境变量 | [链接](../requirement/REQ-0153_CLEANUP_AISDK_DEPS_ENV.md) | done |

## 6. 关键影响点

- **后端**：`apps/agents/src/modules/models/model.service.ts`、`model.controller.ts`、`model.module.ts`；`apps/agents/src/modules/agents/agent-executor.service.ts`、`agent.service.ts`、`executor-engines/native-*-agent-executor.engine.ts`；`apps/agents/src/modules/runtime/runtime-run-diagnosis.service.ts`；`libs/models/src/*`。
- **前端**：`app/frontend/src/services/modelService.ts`（删除 `chat`/`registerModel` 死代码）。
- **数据库**：无 schema 变更（`agent.model.providerId` 已在 schema；数据回填由用户手动处理）。
- **API**：下线 `GET /models`、`GET /models/debug/status`、`POST /models/:modelId/chat|test|register`。
- **依赖/配置**：`app/backend/package.json`、`.env`、`.env.example`。
- **文档**：`docs/TODO.md`（TODO-1 勾选）、`docs/feature/AGENT_MODEL_CHANNEL.md`（追溯表）。

## 7. 风险与依赖

- **前置依赖**：`agent.model.providerId` 数据回填需完成（用户手动处理）；未回填的 Agent 在删除回退后调用模型会报「未绑定渠道」。迁移脚本 `scripts/migrate/agent-model-provider.ts` 暂保留。
- **多模态**：`chatViaChannel/streamChatViaChannel` 当前把 `ContentPart[]` 字符串化；需改为透传（`imageUrl` → `image_url`），由 `ProxyService.inlineRemoteImages` + Adapter 统一处理图片。
- **模型测试**：决策为「砍掉自定义 Key 测试，统一走渠道 Key」，故 `testAgentConnection` 不再注入用户自定义 Key；前端若仍传 `apiKeyId` 将被忽略。
- **流式链路**：`native-streaming` 首轮当前必走旧路径，迁移后需回归验证流式（含 tool_call 回退到 `executeWithToolCalling`）。

## 8. 备注

- 本 plan 为 `docs/TODO.md` TODO-1 的落地执行。
- `AIModel` 类型不含 `providerId`，迁移仍沿用 `AIModel & { providerId?: string }` 扩展，不新增 `organizationId` 等已下线字段。
