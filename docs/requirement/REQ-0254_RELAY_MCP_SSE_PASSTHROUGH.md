# Requirement: REQ-0254_RELAY_MCP_SSE_PASSTHROUGH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0254 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-e1819d2d-81ac-4a19-9bc2-84b2dff7518d |
| 状态 | draft |
| 创建日期 | 2026-12-22 |
| 最后更新 | 2026-12-22 |

## 2. 需求描述

### 2.1 背景

REQ-0253 在 seagull 侧实现了 streamable-http 的 GET SSE 通道。但 DSH 客户端直连的是 rock relay（`/v1/bots/{no}/mcp`），当前 relay 的 `handle` 对非 POST 请求一律 405（`relay.ts`），GET SSE 请求无法到达 seagull，seagull 推送的 `notifications/tools/list_changed` 事件也无法回传到客户端。

本需求让 relay 透传 MCP 的 GET SSE 双向流：把客户端的 GET 请求转发到 seagull，并把 seagull 的 `text/event-stream` 响应流式回传。

### 2.2 目标

- relay 放行 `GET /v1/bots/{no}/mcp`（鉴权同 POST）。
- GET 请求转发到 `${cloudBaseUrl}/api/v1/mcp`，并透传 `text/event-stream` 长连接流式响应。

### 2.3 验收条件

- [ ] `GET /v1/bots/{no}/mcp`（鉴权通过）转发到 seagull `/api/v1/mcp`，响应 `text/event-stream` 原样流式透传。
- [ ] 转发请求带 provenance 头（`x-seagull-agent-bot-id` / `x-seagull-relayed: true` / connector key 等），与现有 `forwardMcp` POST 一致。
- [ ] 现有 MCP `tools/list`、`tools/call`、`seagull_register_bot_session` 门禁不回归。
- [ ] rock-llm-relay 单测全绿（`tests/apply.spec.ts`）。

## 3. 技术方案摘要

### 3.1 文件级实施指导

| 文件（修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `rock/packages/rock/rock-llm-relay/src/relay.ts` | ① `handle`：放行 GET——`if (req.method !== 'POST' && req.method !== 'GET')` 才 405；GET 且 `route.pathSuffix === '/mcp'` 时走新的 `handleMcpGet`（鉴权 `authorized` + `resolveAgentBotId` 同现有逻辑）；② `forwardMcp` 增加 `method` 参数（默认 `'POST'`），GET 时 `method: 'GET'`、不设 `content-type`/`body`；③ 新增 `handleMcpGet`：构造 GET 转发、复用 `pipeResponse` 流式透传 | `forwardMcp(route, rawBody?, method?: 'POST'|'GET')`；GET 转发头与 POST 一致（provenance + connector key），无 body | GET SSE 请求被透传，事件流逐块回传、连接保持 |

### 3.2 关键实现要点

- `handle` 现有结构（`relay.ts` ~287 行）：`if (req.method !== 'POST') return 405`。改为 `if (req.method !== 'POST' && req.method !== 'GET')`；在 `route.pathSuffix === '/mcp'` 分支里，GET 走 `handleMcpGet`（POST 继续走现有 `handleMcp`）。
- `handleMcpGet`：复用 `forwardMcp(route, undefined, 'GET')` 拿到上游 `Response`（`text/event-stream`，body 为可读流），再 `await this.pipeResponse(res, upstream)`。`pipeResponse` 已用 `getReader()` 逐块 `res.write`（`relay.ts` ~836），天然支持 SSE 长连接；确认 `res.flushHeaders()` 已在 `pipeResponse` 开头（是的，第 840 行）。
- `forwardMcp` 的 GET 分支：不设 `content-type`（GET 无 body），`method: 'GET'`，其余 provenance 头（`x-seagull-agent-bot-id` / `x-seagull-connector-client-id` / `x-seagull-relayed` / `x-seagull-llm-source` / connector key / employee id）与 POST 完全一致，以便 seagull `resolveRelayedAuth` 正常解析。
- 客户端 GET SSE 会带 `Authorization`（relay key）与 `Accept: text/event-stream`，`authorized(req)` 已能校验；`Mcp-Session-Id` 头无需 relay 特判（seagull SSE 不依赖 session 绑定）。

### 影响范围

- **后端**：`rock/packages/rock/rock-llm-relay/src/relay.ts`（+ `tests/apply.spec.ts`）。
- **seagull**：无（REQ-0253 已提供 GET SSE）。
- **前端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0254_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 与 REQ-0253 强耦合：seagull 先提供 GET SSE（REQ-0253），relay 再透传（本需求）；两者合入后，DSH 客户端经 relay 才能建立 SSE 并收到 `tools/list_changed`。
- rock 为独立 git 仓库（分支 `main`），本需求开发在 rock 仓单独提交，遵循 rock 仓 `AGENTS.md` 的测试/构建约定（vitest，`tests/apply.spec.ts`）。
