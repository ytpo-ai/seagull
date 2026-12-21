# Development: REQ-0254_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0254_DEVELOPMENT |
| 关联 Requirement | [REQ-0254](../requirement/REQ-0254_RELAY_MCP_SSE_PASSTHROUGH.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-2a173a7d-b26a-48cc-8347-26ebb43aac5f |
| 开发日期 | 2026-12-22 |
| 状态 | 已完成 |

## 2. 实现摘要

rock relay 放行 `GET /v1/bots/{no}/mcp`，把客户端 GET 转发到 seagull 的 `/api/v1/mcp`，并将上游 `text/event-stream` 响应逐块流式回传，补齐 MCP streamable-http 的 GET SSE 双向流通道。

核心改动：`handle` 放行 GET 且仅 `/mcp` 路径走新增的 `handleMcpGet`（非 `/mcp` 的 GET 仍 405，鉴权、路由解析、`resolveAgentBotId` 与 POST 一致）；`forwardMcp` 增加 `method` 参数（默认 `'POST'`），GET 时不设 `content-type`、不带 body，provenance 头与 connector key 不变；`handleMcpGet` 复用 `pipeResponse` 流式透传（保留 `flushHeaders()` 与逐块 `res.write`），并透传上游 `cache-control`。`tools/list` 注入、`tools/call` 门禁与 `seagull_register_bot_session` 拦截逻辑未改动。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-llm-relay/src/relay.ts` | `handle` 放行 GET，仅 `/mcp` 走 `handleMcpGet`，非 `/mcp` 的 GET 返回 405；`forwardMcp(route, rawBody?, method = 'POST')` 支持 GET（无 `content-type`/body）；新增 `handleMcpGet` 记录转发并通过 `pipeResponse` 透传 SSE；`pipeResponse` 透传 `cache-control` |
| `rock/packages/rock/rock-llm-relay/tests/mcp-gate.spec.ts` | 新增 GET SSE 流式透传用例（校验请求 method/无 body/无 content-type/provenance 头、逐块回传与 keep-alive、`cache-control`、`onForward` 记录）、GET 鉴权 401、非 MCP GET 405、GET 上游失败 502 用例 |

### 前端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 单元测试通过：`pnpm vitest run packages/rock/rock-llm-relay/tests` → 6 个测试文件 / 71 个用例全绿（含 `tests/apply.spec.ts` 2 个用例、`tests/mcp-gate.spec.ts` 14 个用例）。
- [x] Lint / TypeCheck 通过：`tsx scripts/run-oxlint.ts` 改动文件 0 warning / 0 error；`tsc -b packages/rock/rock-llm-relay/tsconfig.json` 通过。
- [x] 功能验证通过：GET `/v1/bots/{no}/mcp` 无 body 转发到 `${cloudBaseUrl}/api/v1/mcp`，上游 SSE 首块与心跳块在流关闭前逐块到达客户端，连接保持；现有 `tools/list`、`tools/call`、register 门禁用例不回归。
- 验证说明：`tests/apply.spec.ts` 一并执行通过；端到端真实 seagull GET SSE 依赖 REQ-0253（seagull 侧 GET SSE）合入。

## 5. 踩坑记录

- relay 的 `handle` 原先在路由解析前统一拒绝非 POST；仅放开 method 检查会让非 `/mcp` 的 GET 落入 LLM 转发路径，因此解析路由后额外对「GET 且非 `/mcp`」返回 405。
- GET SSE 无 body，`forwardMcp` 不能设置 `content-type: application/json`，否则上游会把它当成带 body 的 JSON-RPC 请求；provenance 头与 connector key 保持与 POST 一致，确保 seagull `resolveRelayedAuth` 正常解析。
- `pipeResponse` 已具备 `flushHeaders()` + `getReader()` 逐块 `res.write`，天然支持 SSE 长连接；补充透传上游 `cache-control`，保留 `no-cache` 语义。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
