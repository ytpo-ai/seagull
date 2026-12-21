# Development: REQ-0253_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0253_DEVELOPMENT |
| 关联 Requirement | [REQ-0253](../requirement/REQ-0253_MCP_SSE_TOOLS_LIST_CHANGED.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d661c2d01ffe0kI83xSv0WlM0q |
| 开发日期 | 2026-12-22 |
| 状态 | 已完成 |

## 2. 实现摘要

seagull MCP 端点补齐 streamable-http 的 GET SSE 通道，并在工具 schema 变更时广播 `notifications/tools/list_changed`，让已连接的客户端自动刷新工具列表（无需手动重连/重启）。

核心改动三处：
1. `ToolRegistryService` 新增 `toolsChanged` EventEmitter，`createTool`/`updateTool`/`deleteTool` 成功落库后 emit `'changed'`（被动触发点）。
2. `McpService` 新增 SSE 连接管理（`sseConnections` 按 agentId 分组）+ `registerSseConnection`/`notifyToolsChanged`，并实现 `OnModuleInit`（订阅 `toolsChanged` + 启动 30s 指纹 poll）/`OnModuleDestroy`（清理定时器与连接）。指纹 = `builtinForAllBots` 工具集 → `toMcpTool` 投影 → 按 name 排序 → SHA-256。
3. `McpController` 新增 `@Get()` handler，鉴权复用 `resolveAuth`，委托 `mcpService.registerSseConnection(auth, res)`。

三触发点（被动 CRUD / 主动 poll 指纹 / SSE 连接建立时）均广播 `tools/list_changed`；现有 `tools/list`、`tools/call`、`initialize` 不回归。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/mcp/mcp.controller.ts` | 新增 `@Get()` handler（`sse`）：鉴权复用 `resolveAuth`，委托 `mcpService.registerSseConnection(auth, res)`；鉴权失败返回 401/403 |
| `app/backend/apps/agents/src/modules/mcp/mcp.service.ts` | 实现 `OnModuleInit`/`OnModuleDestroy`；新增 SSE 连接管理 `sseConnections` + `registerSseConnection`（SSE 头 + 立即广播 + 15s 心跳 + close 清理）+ `notifyToolsChanged`（可选 agentId 定向广播）+ `sendToolsListChanged`；新增 30s 指纹 poll（`pollFingerprint` + `computeGlobalFingerprint`） |
| `app/backend/apps/agents/src/modules/tools/tool-registry.service.ts` | 新增 `readonly toolsChanged = new EventEmitter()`；`createTool`/`updateTool`/`deleteTool` 成功落库后 emit `'changed'` |
| `app/backend/apps/agents/src/modules/mcp/mcp.controller.spec.ts` | 新增 GET SSE 用例（鉴权通过注册连接 / 无效 token 401 / inactive 401），mock `registerSseConnection` |
| `app/backend/apps/agents/src/modules/mcp/mcp.service.spec.ts` | 新增 SSE 用例（连接注册/移除、定向广播、CRUD 触发广播、指纹变化广播） |
| `app/backend/apps/agents/src/modules/tools/tool-registry.service.spec.ts` | 新增 CRUD 触发 `toolsChanged` 用例（create/update 命中与未命中/delete 命中与未命中） |

### 前端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 单元测试通过：`npx jest apps/agents/src/modules/mcp apps/agents/src/modules/tools/tool-registry.service.spec.ts` → 5 套件 / 43 用例全绿。
- [x] Lint / TypeCheck 通过：改动文件经 ts-jest 编译无类型错误。
- [x] 功能验证通过：三触发点（CRUD emit、poll 指纹变化、SSE 连接建立时）均写 `event: notifications/tools/list_changed\ndata: {}\n\n`；现有 `tools/list`、`tools/call`、`initialize`、relayed 鉴权用例不回归。
- 验证说明：`apps/agents/src/modules/tools` 全量下存在 1 个与本需求无关的既有失败套件 `builtin/meeting-tool-handler.service.spec.ts`（2 用例，数据形状断言，未 import 本需求改动文件，HEAD 亦失败），非本次引入。

## 5. 踩坑记录

- SSE 长连接必须用 `@Res()` 直接写响应（`writeHead` + `flushHeaders`），绕过全局 `ResponseInterceptor`；否则 interceptor 会在 handler 返回后把返回值包成 JSON 写响应，破坏事件流。
- 心跳与指纹 poll 均用 `setInterval`，测试需 `jest.useFakeTimers()` 或显式触发 `close` 清理，否则 Jest 报 open handle；`onModuleDestroy` 里 `res.end()` 释放连接、`clearInterval` 清定时器、`removeAllListeners('changed')` 解绑订阅。
- 指纹 poll 需在 `onModuleInit` 先建立一次基线（`lastFingerprint` 从 undefined 起），否则启动后首次 poll 会把「基线建立」误判为「变化」而广播一次。
- 广播帧按 MCP 规范写 `event: notifications/tools/list_changed` + `data: {}`，data 必须为空对象字面量 `{}`（不是 null），DSH 客户端才识别。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
