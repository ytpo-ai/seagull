# Requirement: REQ-0168_TOOL_EXEC_AUTH_UNIFY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0168 |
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

工具执行鉴权现在走三条口径：`ak_live/as_live`→JWT、internal-context（HMAC 签名）、legacy。`authorizeToolExecution` 里 `authMode` 分支分散、scope/whitelist 语义与 project/bot 新模型不匹配。

### 2.2 目标

将工具执行鉴权统一为 **project key / bot key** 两条：

- project key → `projectId` 授权（项目级写）；
- bot key → `agentId` → `agent.projectId + projectRole` 授权（bot 级）。

删除 `ak_live/as_live`→JWT 分支；工具执行链内 HMAC 豁免（跨服务 API 的 HMAC 保留）。

### 2.3 验收条件

- [ ] `/api/tools/:id/execute` 只认网关转发的 project / bot context，不再认 JWT（`ak_live/as_live`）。
- [ ] `authorizeToolExecution` 统一判定：project key 按 `projectId`；bot key 按 `agentId → projectId + projectRole`。
- [ ] `internal-context.middleware.ts` 对 `/api/tools/*` 豁免 HMAC（同 `/api/v1/*`）。
- [ ] 工具链内不再出现 HMAC 签名调用（`InternalApiClient` 跨服务 API 保留）。

## 3. 技术方案摘要

- `agent-tool-auth.guard.ts` / `tool.controller.ts`：删除 JWT 分支，接收 project/bot context。
- `tool-execution.service.ts` `authorizeToolExecution`：按 auth 上下文类型统一授权判定。
- `internal-context.middleware.ts`：`/api/tools/*` 豁免 HMAC。

### 影响范围

- **后端**：`agent-tool-auth.guard.ts`、`tool.controller.ts`、`tool-execution.service.ts`、`internal-context.middleware.ts`。
- **API**：`/api/tools/:id/execute` 鉴权模型变更。
- **数据库**：无（授权读 `agents.projectId/projectRole`，见 REQ-0165）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0168_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 服务端授权**逐次实时复核**，不信任外部 agent 传的 `projectId/botId`（与 REQ-0165 数据模型 + 本项目职级/委托方向守卫同源）。
- 与 REQ-0170（删 `ak_live/as_live`）先后衔接：先切鉴权来源，再删旧凭证链路。
