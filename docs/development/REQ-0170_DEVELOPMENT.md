# Development: REQ-0170_REMOVE_AGENT_TOOL_JWT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0170_DEVELOPMENT |
| 关联 Requirement | [REQ-0170_REMOVE_AGENT_TOOL_JWT](../requirement/REQ-0170_REMOVE_AGENT_TOOL_JWT.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

删除 `ak_live/as_live` → HS256 JWT 的凭证签发/校验/吊销全链路：删除两个 schema、`agent-tool-auth.service.ts`（及其 spec）、`tool.controller.ts` 的 5 个 auth 端点、`tool.module.ts` 相关 provider/schema 注入；清理 `TOOLS_AUTH_MODE` 与 `AGENT_TOOLS_JWT_*`/`AGENT_TOOLS_CREDENTIAL_PEPPER` 环境变量（`.env.example`）。工具链不再残留 JWT 鉴权路径。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/agent-tool-credential.schema.ts` | 删除 |
| `app/backend/apps/agents/src/schemas/agent-tool-token-revocation.schema.ts` | 删除 |
| `app/backend/apps/agents/src/modules/tools/agent-tool-auth.service.ts` | 删除 |
| `app/backend/apps/agents/src/modules/tools/agent-tool-auth.service.spec.ts` | 删除 |
| `app/backend/apps/agents/src/modules/tools/tool.controller.ts` | 删除 5 个 auth 端点 + 注入 |
| `app/backend/apps/agents/src/modules/tools/tool.module.ts` | 移除 JWT service/schema |
| `app/backend/.env.example` | 清理 `TOOLS_AUTH_MODE`/`AGENT_TOOLS_JWT_*`/`AGENT_TOOLS_CREDENTIAL_PEPPER` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_tool_credentials` / `agent_tool_token_revocations` | 集合删除（代码已无引用） |

## 4. 验证结果

- [x] TypeCheck 通过（`nest build agents` + `build:all`）
- [x] 全量 grep 确认无 `AgentToolAuthService`/`AgentToolCredential`/`TOOLS_AUTH_MODE`/`AGENT_TOOLS_JWT_*` 残留
- 验证说明：`agent-tool-auth.guard` 已改由 `AgentApiKeyService` 支撑，不再依赖 JWT。

## 5. 踩坑记录

- `AGENT_TOOLS_JWT_SECRET` 仍残留于实际 `.env`（未提交、gitignore），代码已不再读取，无运行时影响。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
