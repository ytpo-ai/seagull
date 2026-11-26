# Requirement: REQ-0147_LLM_SESSION_ID_PASSTHROUGH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0147 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（LLM Proxy / Rock 中继） |
| 所属 Plan | [ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN](../plan/ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-c8399b9a-30e2-4786-b71a-27d8cc58b469 |
| 状态 | in-progress |
| 创建日期 | 2026-11-26 |
| 最后更新 | 2026-11-26 |

## 2. 需求描述

### 2.1 背景

LLM 请求经 `rock-llm-relay` 转发到 Seagull 时，`forward()` 只打 `x-seagull-*` 溯源 header，丢弃了入站会话头；Seagull 侧归并 `agent_sessions` 的主键只读 `body.sessionId`，`provenance.rockSessionId` 未参与归并。同时 `x-dsh-session-id` 命名与 Rock 语境不符。本需求打通「会话 id 透传 + 归并」主干。

### 2.2 目标

1. 统一会话 header 为 `x-rock-session-id`（原 `x-dsh-session-id`）。
2. `rock-llm-relay` 透传入站会话头到 Seagull。
3. Seagull 以 `x-rock-session-id`（`provenance.rockSessionId`）作为归并主键（优先于 `body.sessionId`）。
4. `cloud-llm-adapter` 显式带 `x-rock-session-id` header。

### 2.3 验收条件

- [ ] `x-dsh-session-id` 全链路改名 `x-rock-session-id`，无新旧名并存。
- [ ] `rock-llm-relay` 转发请求携带入站的 `x-rock-session-id` / `x-session-id` / `x-conversation-id`。
- [ ] Seagull 同一 `x-rock-session-id` 的多轮 LLM 调用归并到同一 `agent_sessions`（`id: <rockSessionId>`），`agent_messages.sessionId` 正确回填。
- [ ] `cloud-llm-adapter` 出站请求带 `x-rock-session-id`（= DSH `sessionId`）。
- [ ] 相关单测通过（relay 转发头断言 + Seagull 归并优先级）；CONNECTOR 追溯表登记。

## 3. 技术方案摘要

- **Rock `rock-llm-relay`**：`PROVENANCE_HEADERS` 增加 `sessionId: 'x-rock-session-id'`；`sessionIds()` 读 `x-rock-session-id`；`forward()` 把入站 `x-rock-session-id` / `x-session-id` / `x-conversation-id` 透传到出站。
- **Rock `cloud-llm-adapter`**：`run()` 增加 `x-rock-session-id: options.sessionId` header。
- **Seagull `llm-proxy`**：`extractProvenance()` 读 `x-rock-session-id` → `rockSessionId`；`beginProxyTurn`/`resolveSessionId` 接收 `provenance`，主键优先级 `provenance.rockSessionId` → `body.sessionId` → `bot-<uuid>`。

### 影响范围

- **后端（Seagull）**：`modules/connectors/llm-proxy/llm-proxy.controller.ts` / `llm-proxy.service.ts` / `llm-proxy.types.ts`。
- **Rock**：`packages/rock/rock-llm-relay/src/relay.ts` / `types.ts`；`packages/rock/cloud-llm-adapter/src/adapter.ts`。
- **数据库**：无结构变更（复用 `agent_sessions.id`）。
- **API**：header `x-rock-session-id`（原 `x-dsh-session-id`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0147_DEVELOPMENT.md) | 进行中 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 与 REQ-0111（会话持久化）、REQ-0112（relay 转发日志双 session id）互补：本需求让 `rockSessionId` 真正有值、可透传、可归并。
- 依赖 REQ-0148 完成「父会话 id 下发」后，场景1（Rock 任务外派）才能端到端归并到父任务会话。
