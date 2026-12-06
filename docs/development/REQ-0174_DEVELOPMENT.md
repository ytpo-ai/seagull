# Development: REQ-0174_SEAGULL_MCP_SERVER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0174_DEVELOPMENT |
| 关联 Requirement | [REQ-0174_SEAGULL_MCP_SERVER](../requirement/REQ-0174_SEAGULL_MCP_SERVER.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [SEAGULL_MCP_SERVER_PLAN](../plan/SEAGULL_MCP_SERVER_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-46ff1bda-03f9-4bcc-b209-eee470402b77 |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

新增 Seagull MCP 端点 `POST /api/v1/mcp`（Streamable HTTP / JSON-RPC 2.0，纯 JSON 响应），支持 `initialize` / `tools/list` / `tools/call`，双 key 鉴权：bot key（`sk-agent-*` → `resolveAgentByKey`）与 project key（`sk-proj-*` → 网关转发 `x-project-api-key-context`）。`tools/call` 委托 `ToolExecutionService.executeTool` 复用既有工具执行 + 鉴权链；`tools/list` 复用 `AUTH_FREE_TOOL_IDS` 与 `ToolRegistryService`。

## 3. 代码改动点

### 后端（主仓库 app/backend/apps/agents）

| 文件 | 改动说明 |
|------|----------|
| `modules/mcp/mcp.controller.ts` | `POST /api/v1/mcp` 端点，双 key 鉴权 + JSON-RPC 分派，`@Res()` 绕过全局 ResponseInterceptor |
| `modules/mcp/mcp.service.ts` | `initialize` / `listTools` / `callTool`；bot key 工具集 + project key 并集；project key `arguments.agentId` 剥离 |
| `modules/mcp/mcp-key.controller.ts` | `POST /v1/bots/:agentBotId/mcp-key`（connector key 鉴权） |
| `modules/mcp/mcp-key.service.ts` | `listEmployeeBotIds` ownership 校验 + `getRuntimeKeyPlaintext` 取/签 bot key |
| `modules/mcp/mcp.module.ts` | 装配（Mongoose Agent + AgentApiKeyModule + ToolModule + ConnectorsModule） |
| `modules/mcp/mcp.types.ts` | `McpAuthContext` / `McpTool` / `CallToolResult` / `McpRpcError` |
| `modules/tools/tool-registry.service.ts` | 新增 `toMcpTool(tool)`（name=canonicalId、description、inputSchema 归一化） |
| `modules/agent-api-keys/agent-api-key.service.ts` | `getRuntimeKeyPlaintext` 增加可选 `name`（默认 `runtime-internal`） |
| `app.module.ts` | 注册 `McpModule` |
| `security/internal-context.middleware.ts` | 豁免 `/api/v1/mcp`（自鉴权）+ 解码网关 project key 上下文 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无新增集合（复用 `agent_api_keys` / `agents`） |

## 4. 验证结果

- [x] 后端 `tsc --noEmit`（agents）通过
- [x] 后端 `eslint`（改动文件）无告警
- [x] 后端 `jest`：mcp / mcp-key / agent-api-key / tool-registry 4 spec 18 用例通过
- 验证说明：覆盖双 key 鉴权、两种 `tools/list` 工具集合、`tools/call` 成功与工具级失败映射、project key 缺 `agentId` 抛 `-32602`、mcp-key ownership 拒绝与「有则取、无则签」。

## 5. 踩坑记录

- project key 无单 agent 映射 → `tools/list` 返回允许 agent 集合的工具并集，`tools/call` 用保留键 `arguments.agentId` 指定目标 agent（执行前剥离）。
- `/api/v1/mcp` 必须加入 `InternalContextMiddleware` 豁免列表，否则走 HMAC 分支直接 401；project key 上下文依赖该分支里的 `decodeGatewayContexts` 解码。
- MCP 返回原始 JSON-RPC，需 `@Res()` 绕过全局 `ResponseInterceptor`（否则被包成 `{ code, message, data }`）。
- `tools/call` 工具级失败映射为 `isError: true`（HTTP 200），仅协议级错误走 JSON-RPC `error`。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
