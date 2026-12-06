# Requirement: REQ-0151_LEGACY_PROVIDER_PATH_MIGRATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0151 |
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

`ModelService.chat/streamingChat` 目前是「有 `providerId` 走渠道、无 `providerId` 回退旧 Provider」的双路径路由。经核查，仍有 3 条实质路径走旧 Provider，另有若干冗余旧注册调用，导致旧代码无法删除。

### 2.2 目标

让所有模型调用统一走渠道驱动，使旧 Provider 回退路径不可达，为后续删除旧代码创造条件。

### 2.3 验收条件

- [ ] native 流式首轮 `streamingChat` 透传 `providerId`（来自 `input.modelConfig`）。
- [ ] `testAgentConnection` 砍掉自定义 Key 分支，模型测试统一走渠道 Key（忽略 `apiKeyId`）。
- [ ] `chatViaChannel/streamChatViaChannel` 将 `ContentPart[]` 透传给 `ProxyService`（`imageUrl` → `image_url`），不再字符串化。
- [ ] 删除 `createAgent` / 两个 native engine / diagnosis 的冗余 `ensureProvider/ensureProviderWithKey` 调用。
- [ ] `chat/streamingChat` 移除无 `providerId` 的旧回退分支；无 `providerId` 时抛出明确错误。
- [ ] `pnpm run lint` + `pnpm run typecheck` 通过。

## 3. 技术方案摘要

1. `native-streaming-agent-executor.engine.ts` 的 `streamOnce()`：`streamingChat` 的 `modelId` 改用 `input.modelConfig.id`，options 增加 `...(providerId ? { providerId } : {})`。
2. `agent-executor.service.ts` 的 `testAgentConnection()`：删除 `runModelTest` 中 `customApiKey` 分支与 `registerProvider`，统一 `providerId = modelConfig.providerId` 走渠道。
3. `model.service.ts`：新增消息转换把 `ContentPart` 映射为 Proxy 标准格式（`{type:'text',text}` / `{type:'image_url',image_url:{url,detail}}`），文本与图片原样透传。
4. `model.service.ts`：删除 `providers` Map、`registerProvider/ensureProvider/ensureProviderWithKey/getProvider/chatViaLegacyProvider/shouldUseAIV2Provider/parseCsvEnv/createGenericProvider/getAvailableModels/initializeDefaultModels`；`chat/streamingChat` 直接要求 `providerId`。
5. 删除 `agent.service.ts`、`native-agent-executor.engine.ts`、`runtime-run-diagnosis.service.ts` 中对应的旧注册调用。

### 影响范围

- **后端**：`apps/agents/src/modules/models/model.service.ts`、`apps/agents/src/modules/agents/agent-executor.service.ts`、`agent.service.ts`、`executor-engines/native-*-agent-executor.engine.ts`、`apps/agents/src/modules/runtime/runtime-run-diagnosis.service.ts`。
- **前端**：无。
- **数据库**：无。
- **API**：`testAgentConnection` 行为变化（不再支持自定义 Key 测试）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0151_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 数据回填 `agent.model.providerId` 由用户手动处理，本需求假定已完成；未回填的 Agent 会因无 `providerId` 报错。
