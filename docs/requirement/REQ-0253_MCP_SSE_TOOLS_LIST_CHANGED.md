# Requirement: REQ-0253_MCP_SSE_TOOLS_LIST_CHANGED

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0253 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-e1819d2d-81ac-4a19-9bc2-84b2dff7518d |
| 状态 | draft |
| 创建日期 | 2026-12-22 |
| 最后更新 | 2026-12-22 |

## 2. 需求描述

### 2.1 背景

REQ-0252 把 `botSessionAuth` 显式注入到每个工具的 `inputSchema`，但实践发现：已连接的 DSH 客户端（经 relay 转发）**不会自动刷新工具列表**。原因是 DSH 客户端只认 MCP 标准通知 `notifications/tools/list_changed`（走 streamable-http 的 SSE 通道），而当前 seagull MCP 端点（`POST /api/v1/mcp`）**只有请求-响应、没有 GET SSE 通道**；且 relay 隔离了 seagull 的 schema 变更（DSH 直连的是 relay，seagull 重启/变更对 relay 透明），客户端感知不到变化。

本需求在 seagull 侧实现 streamable-http 的 GET SSE 通道，并在工具 schema 变更时主动广播 `notifications/tools/list_changed`，让已连接的客户端自动重新拉取工具列表。relay 侧的双向流透传由 REQ-0254 承接。

### 2.2 目标

- seagull MCP 端点新增 `GET /api/v1/mcp`，返回 `text/event-stream`，实现标准 streamable-http 的 SSE 通道。
- 在以下时机向已连接的 SSE 客户端广播 `notifications/tools/list_changed`：
  1. **被动**：工具 CRUD（create/update/delete）成功后；
  2. **主动 poll**：定时器（默认 30s）重算「全局工具投影指纹」，指纹变化时；
  3. **SSE 连接建立时**：发一次（覆盖 seagull 重启后客户端重连 SSE 的场景）。

### 2.3 验收条件

- [ ] `GET /api/v1/mcp`（鉴权通过）返回 `200 text/event-stream`，并保持连接（心跳）。
- [ ] 工具 CRUD 成功后，已连接的 SSE 客户端收到 `notifications/tools/list_changed`。
- [ ] 主动 poll 检测到指纹变化时，广播 `notifications/tools/list_changed`。
- [ ] SSE 连接建立时立即收到一次 `notifications/tools/list_changed`。
- [ ] 现有 `tools/list`、`tools/call`、`initialize` 行为不回归；agents 模块相关 jest 全绿。

## 3. 技术方案摘要

### 3.1 文件级实施指导

| 文件（修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/modules/mcp/mcp.controller.ts` | 新增 `@Get()` handler（`@Controller('v1/mcp')` 下），鉴权复用现有 `resolveAuth(req)`，委托 `this.mcpService.registerSseConnection(auth, res)` | 方法签名 `sse(@Req() req, @Res() res): Promise<void>` | GET 鉴权失败返回 401/403；成功进入 SSE |
| `app/backend/apps/agents/src/modules/mcp/mcp.service.ts` | ① 新增 SSE 连接管理：`private readonly sseConnections = new Map<string, Set<Response>>()` + `registerSseConnection(auth, res)` + `notifyToolsChanged(agentId?)`；② 新增指纹缓存 `private lastFingerprint?: string` + `private pollTimer?: NodeJS.Timeout`，`onModuleInit` 启动 `setInterval`(30s)、`onModuleDestroy` 清理；③ `onModuleInit` 里订阅 `toolRegistryService.toolsChanged` | SSE 头 `Content-Type: text/event-stream` / `Cache-Control: no-cache` / `Connection: keep-alive`；事件帧 `event: notifications/tools/list_changed\ndata: {}\n\n`；心跳 `: ping\n\n`(15s) | CRUD/指纹变化/连接建立三触发点均广播；连接 close 移除 |
| `app/backend/apps/agents/src/modules/tools/tool-registry.service.ts` | 新增 `readonly toolsChanged = new EventEmitter()`（`import { EventEmitter } from 'events'`），在 `createTool`/`updateTool`/`deleteTool` 成功落库后 `this.toolsChanged.emit('changed')` | 事件名 `'changed'`，无载荷 | 工具 CRUD 后 `toolsChanged` 触发 |
| 测试 | `mcp.controller.spec.ts` 增 GET SSE 用例（mock `registerSseConnection`）；`mcp.service.spec.ts` 增连接注册/移除、`notifyToolsChanged`、指纹 poll 变化广播用例；`tool-registry.service.spec.ts` 增 CRUD 触发 `toolsChanged` 用例 | — | jest 全绿 |

### 3.2 关键实现要点

- **SSE 注册**（`registerSseConnection`）：`res.writeHead(200, {...})` + `res.flushHeaders()` → 加入 `sseConnections`（按 `auth.agentId`）→ 立即 `sendToolsListChanged(res)` → 启动 15s 心跳 → `res.on('close', ...)` 移除连接并清心跳。
- **广播**（`notifyToolsChanged(agentId?)`）：不传 `agentId` 广播所有连接；传则只广播该 agent 的连接。`sendToolsListChanged(res)` 写 `event: notifications/tools/list_changed\ndata: {}\n\n`。
- **主动 poll 指纹**：`computeGlobalFingerprint()` = `getBuiltinForAllBotsToolIds()` → `getToolsByIds(ids)` → `map(toMcpTool)` → 按 `name` 排序 → `JSON.stringify` → `crypto.createHash('sha256')`。每 30s 对比 `lastFingerprint`，变化则 `notifyToolsChanged()`（全局广播）。用 `builtinForAllBots` 集合作代表，因为 REQ-0252 这类「投影层代码变化」是全局注入、影响所有工具。
- **无循环依赖**：`ToolRegistryService`（tools 模块）只新增 `EventEmitter` 字段、不依赖 mcp 模块；`McpService` 已注入 `toolRegistryService`（`mcp.service.ts` 现有构造），直接订阅其 `toolsChanged`。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/mcp/`、`.../tools/tool-registry.service.ts`。
- **前端**：无。
- **数据库**：无。
- **API**：MCP 端点新增 `GET /api/v1/mcp`（streamable-http SSE）；`tools/list` 等现有方法不变。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0253_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 本需求修订 REQ-0252 的「仅注入 schema、不通知客户端」局限；REQ-0252 的 `injectBotSessionAuth` 与 `callTool` 剥离逻辑不变。
- 端到端生效依赖 REQ-0254（relay 透传 GET SSE）：seagull 直连可独立验收本需求，但经 relay 的 DSH 客户端需 REQ-0254 合入后才收到通知。
- SSE 连接建立时即发一次 `list_changed` 属「无害冗余」（客户端初始 list 后多 list 一次），换取「重启后重连自动刷新」的简单性。
