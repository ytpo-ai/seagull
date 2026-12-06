# Requirement: REQ-0170_REMOVE_AGENT_TOOL_JWT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0170 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

`ak_live/as_live`（Agent Tool 凭证）→ HS256 JWT 是旧的外部工具执行鉴权，将被 project key / bot key 取代。需全链路删除。

### 2.2 目标

删除 `ak_live/as_live` → JWT 的凭证签发、校验、吊销全链路，清理相关 schema、端点、环境变量分支。

### 2.3 验收条件

- [ ] 删除 `agent-tool-credential.schema.ts`、`agent-tool-token-revocation.schema.ts`。
- [ ] 删除 `agent-tool-auth.service.ts`（JWT 签发/验证）及其 guard JWT 分支。
- [ ] 删除 `POST /api/tools/auth/*`（credentials / agent-token / revoke / rotate）端点。
- [ ] 清理 `TOOLS_AUTH_MODE` 相关分支与环境变量（`AGENT_TOOLS_JWT_*`、`AGENT_TOOLS_CREDENTIAL_PEPPER`）。
- [ ] 工具执行链不再残留任何 JWT 鉴权路径。

## 3. 技术方案摘要

- 删除 `agent-tool-auth.service.ts`、`agent-tool-auth.guard.ts`（JWT 部分）、两个 schema、`tool.controller.ts` 的 auth 端点。
- `tool.module.ts` 移除相关 provider 注入。
- `internal-context.middleware.ts` 移除 `TOOLS_AUTH_MODE` / `/api/tools/auth/*` 豁免分支。

### 影响范围

- **后端**：`agent-tool-auth.*`、`agent-tool-credential.schema`、`agent-tool-token-revocation.schema`、`tool.controller.ts`、`tool.module.ts`、`internal-context.middleware.ts`。
- **数据库**：删除 `agent_tool_credentials`、`agent_tool_token_revocations` 集合（或标记弃用）。
- **API**：`/api/tools/auth/*` 删除。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0170_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0168（鉴权来源已切换到 project/bot key）先行完成，否则会中断工具调用。
- 旧 `AGENT_TOOL_AUTH_JWT_CREDENTIAL_TECHNICAL_DESIGN.md` 文档随本需求一并标记弃用（见 REQ-0172）。
