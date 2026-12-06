# Development: REQ-0167_GATEWAY_BOT_PROJECT_KEY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0167_DEVELOPMENT |
| 关联 Requirement | [REQ-0167_GATEWAY_BOT_PROJECT_KEY](../requirement/REQ-0167_GATEWAY_BOT_PROJECT_KEY.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

网关 `GatewayAuthGuard` 新增 `sk-agent-*` 分支：**透传** Bearer 给下游 agents（复用 `resolveAgentByKey`），网关不挂 `agent_api_keys` DB 模型。`GatewayProxyService` 转发 `x-agent-api-key-context` 标记头；`sk-proj-*` 既有行为保持不变。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/gateway/src/gateway-auth.guard.ts` | 新增 `sk-agent-*` 透传分支（`agentApiKeyContext` + role=agent-api-key） |
| `app/backend/apps/gateway/src/gateway-proxy.service.ts` | 转发 `x-agent-api-key-context`（base64url） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 网关不新增 DB 模型 |

## 4. 验证结果

- [x] TypeCheck 通过（`nest build gateway`）
- 验证说明：bot/project key 前缀分派正确（bot 透传、project 走原逻辑）。

## 5. 踩坑记录

- 网关签发的 `x-user-context`（role=agent-api-key）对下游 HMAC 仍有效，故 agents 中间件无需为 bot key 额外放宽（仍保留执行端点豁免逻辑，见 REQ-0168）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
