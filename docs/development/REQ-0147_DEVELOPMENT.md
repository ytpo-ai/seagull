# Development: REQ-0147_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0147_DEVELOPMENT |
| 关联 Requirement | [REQ-0147](../requirement/REQ-0147_LLM_SESSION_ID_PASSTHROUGH.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN](../plan/ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-c8399b9a-30e2-4786-b71a-27d8cc58b469 |
| 开发日期 | 2026-11-26 |
| 状态 | 已完成 |

## 2. 实现摘要

打通「LLM 会话 id 透传 + 归并」主干：

1. 统一会话 header 命名 `x-dsh-session-id` → `x-rock-session-id`（Rock 中继读写 + Seagull 读取 + 文档）。
2. `rock-llm-relay` 的 `forward()` 透传入站会话头到 Seagull（此前只打 `x-seagull-*` 溯源，会话头被丢弃）。
3. Seagull 归并主键改为 `provenance.rockSessionId`（`x-rock-session-id`）优先，`body.sessionId` 兜底，最后随机。
4. `cloud-llm-adapter` 在 relay 路由下显式带 `x-rock-session-id`（= DSH `sessionId`，REQ-0148 后优先父会话 id）。

## 3. 代码改动点

### 后端（Seagull）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts` | `extractProvenance` 读 `x-rock-session-id`（原 `x-dsh-session-id`） |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | `beginProxyTurn`/`resolveSessionId` 接收 `provenance`，主键优先级 `rockSessionId` → `body.sessionId` → `bot-<uuid>` |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.types.ts` | `ConnectorProvenance.rockSessionId` JSDoc 改 `x-rock-session-id` |
| `app/backend/apps/agents/src/schemas/llm-log.schema.ts` | `rockSessionId` JSDoc 改 `x-rock-session-id` |

### Rock（workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-llm-relay/src/types.ts` | `PROVENANCE_HEADERS` 增加 `sessionId: 'x-rock-session-id'`；`rockSessionId` JSDoc 改名 |
| `packages/rock/rock-llm-relay/src/relay.ts` | 新增 `SESSION_HEADER_NAMES` + `sessionHeaders()`；`forward()` 透传 `x-rock-session-id`/`x-session-id`/`x-conversation-id`；`sessionIds()` 读 `PROVENANCE_HEADERS.sessionId` |
| `packages/rock/rock-llm-relay/README.md` | 补「会话头透传」说明 |
| `packages/rock/cloud-llm-adapter/src/adapter.ts` | 新增 `ROCK_SESSION_ID_HEADER`/`PARENT_SESSION_ID_ENV`；relay 路由下发 `x-rock-session-id` |

### 数据库 / Schema

无结构变更（复用 `agent_sessions.id`）。

## 4. 验证结果

- [x] 单元测试通过：Rock `rock-llm-relay` 14 tests、`cloud-llm-adapter` 24 tests、`subagent-*` 116 tests；Seagull `llm-proxy` 25 tests（含新增归并优先级用例）。
- [x] TypeCheck：修改包（`rock-llm-relay`/`cloud-llm-adapter`/`subagent-*`）无类型错误（仓库既有 `rock-observability`/`rock-tool-inventory` 测试类型错误为存量，与本改动无关）。
- 验证说明：relay 单测断言出站请求带 `x-rock-session-id`/`x-session-id`；Seagull 单测断言 `provenance.rockSessionId` 优先归并。

## 5. 踩坑记录

- `forward()` 原只收 `route`+`mappedBody`，透传会话头需把 `sessionHeaders(req)` 一并传入；用 `SESSION_HEADER_NAMES` 统一透传集合，避免散落硬编码 header 名。
- `sessionIds()`（日志用）与 `sessionHeaders()`（转发用）语义不同：前者 `rockSessionId` 有 body `sessionId` 兜底，后者只透传**原始 header**（body 已在 body 里保留）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
