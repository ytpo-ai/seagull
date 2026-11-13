# Requirement: AGENT_RUNTIME_REQ-003_CONNECTOR_SESSION_CONTEXT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_RUNTIME_REQ-003 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（运行时）· [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆召回） |
| 所属 Plan | [SEAGULL_CP_M3_EVENT_INGESTION_PLAN](../plan/SEAGULL_CP_M3_EVENT_INGESTION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

M2 已落地「零改造」LLM Proxy 通路与 `AgentConnector` SPI，但外部 agent 工具尚无「感知角色」的通路：无法绑定某个 seagull agent 角色、无法主动拉取身份/记忆/注入层。本需求落地 `POST /v1/connectors/sessions`（角色绑定）+ `GET /v1/connectors/sessions/:id/context`（上下文拉取）+ `POST /v1/connectors/sessions/:id/complete`（结束会话），是 M3「深度接入」的前置基础（事件上报按 `sessionId` 挂靠，见 REQ-004）。

### 2.2 目标

1. 新增 `connector_sessions` 集合：`sessionId`/`agentId`/`connectorType`/`scenario`/`contextLayers`/`idempotencyKey`/`status`。
2. `createSession` 幂等（B3）：客户端 `idempotencyKey` 唯一约束；无 key 时按 `connectorType+agentId+scenario` 复用未结束会话。
3. `getContext` 组装 `RoleContext`（identity + memory + skills + tier + model），复用 `MemoryRouterService.recall` + `resolveRoleTier` + skill 继承。
4. `completeSession` 结束会话（`status: completed`），为 M4 的「记忆整理 + 行为评价」触发点预留。

### 2.3 验收条件

- [ ] `POST /v1/connectors/sessions` 可用：Bearer agent key → agentId，返回 `sessionId + contextLayers`。
- [ ] `createSession` 幂等：同 `idempotencyKey` 重复建会返回同一 session；无 key 时 `connectorType+agentId+scenario` 复用未结束会话。
- [ ] `GET /v1/connectors/sessions/:id/context` 返回 `RoleContext`（含 `tier` 4 级 + `identity` + `memory` + `skills` + `model`）。
- [ ] `POST /v1/connectors/sessions/:id/complete` 标记会话结束；重复 complete 幂等。
- [ ] 越权防护：session 归属校验，A 的 key 不能读 B 的 session。
- [ ] 相关单测通过；`AGENT_RUNTIME.md` / `AGENT_MEMO.md` 追溯表登记；roadmap §5 M3 状态更新。

## 3. 技术方案摘要

- **schema**：`app/backend/apps/agents/src/schemas/connector-session.schema.ts`（`sessionId` UUID 唯一、`agentId`、`connectorType`、`scenario`、`contextLayers` string[]、`idempotencyKey`（稀疏唯一索引）、`status` `active/completed`、时间戳）。
- **service**：`modules/connectors/connector-session.service.ts`（`createSession`/`getContext`/`completeSession`）；`createSession` 复用 `AgentApiKeyService.resolveAgentByKey` + `resolveRoleTier`；`getContext` 复用 `MemoryRouterService.recall`（scope=`self`）+ 渲染身份内核（与 `LlmProxyService.renderIdentityBlock` 同源）+ skill 继承查询。
- **controller**：`modules/connectors/connector-session.controller.ts`（`POST /v1/connectors/sessions`、`GET /v1/connectors/sessions/:id/context`、`POST /v1/connectors/sessions/:id/complete`），Bearer 鉴权 + session 归属校验。
- **gateway**：扩展 `gateway-proxy.service.ts` 前缀重写（`/v1/connectors/*` → `/api/v1/connectors/*`）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/`（session service/controller）+ `schemas/connector-session.schema.ts` + `connectors.module.ts` 注册。
- **前端**：无。
- **数据库**：新增 `connector_sessions` 集合。
- **API**：`POST /v1/connectors/sessions`、`GET /v1/connectors/sessions/:id/context`、`POST /v1/connectors/sessions/:id/complete`（对外）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_RUNTIME_REQ-003_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：B3（createSession 幂等）；CRITICAL #5（可观测——建会失败率/上下文拉取延迟指标）。
- **边界**：本需求只做会话/上下文端点；事件上报（`/events`）留 REQ-004；薄 SDK 留 REQ-004。
- **依赖**：M2（`AgentApiKeyService` / `MemoryRouterService` / `resolveRoleTier` / `AgentConnector` SPI）。
