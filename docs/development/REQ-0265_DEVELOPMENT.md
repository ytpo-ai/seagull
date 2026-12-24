# Development: REQ-0265_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0265_DEVELOPMENT |
| 关联 Requirement | [REQ-0265](../requirement/REQ-0265_ASSISTANT_DIRECT_MCP_ROUTE.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_MCP_CHANNEL_PLAN](../plan/ROCK_ASSISTANT_MCP_CHANNEL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-13d9ede3-aca5-4388-a81c-1e6ca8a649be |
| 开发日期 | 2026-12-24 |
| 状态 | 已完成 |

## 2. 实现摘要

新增专属助理直连云端 MCP 端点 `/v1/bots/:agentBotId/mcp`：connector key 鉴权 + URL 定位 bot，无 relay、无 `botSessionAuth`，与 LLM proxy 的 `/v1/bots/:agentBotId/messages` 对称。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/mcp/mcp.types.ts` | `McpAuthContext` 增 `connector-bot` 分支 |
| `apps/agents/src/modules/mcp/mcp.service.ts` | 注入 `ConnectorClientService`/`SeatClaimService`；新增 `resolveConnectorBotAuth` + `dispatch` + 模块级 `rpcError`；`resolveCallTarget` 将 `connector-bot` 映射为 `relayed` 执行上下文 |
| `apps/agents/src/modules/mcp/mcp.controller.ts` | 重构：复用 `mcpService.dispatch`/`resolveConnectorBotAuth`，移除私有 `dispatch`/`resolveRelayedAuth`/`rpcError` |
| `apps/agents/src/modules/mcp/mcp-bot.controller.ts`（新增） | `@Controller('v1/bots')`，`POST/GET :agentBotId/mcp` |
| `apps/agents/src/modules/mcp/mcp.module.ts` | 注册 `McpBotController` |

## 4. 验证结果

- [x] 单元测试通过（`mcp` 模块 jest 28/28）
- [x] TypeCheck 通过
- 验证说明：新增 `connector-bot` 鉴权、越权 403、inactive 401、直连 dispatch 等用例。

## 5. 踩坑记录

- `McpController` 与 `McpBotController` 共享分发/鉴权逻辑，故将 `dispatch` 下沉到 `McpService`、`resolveRelayedAuth` 泛化为 `resolveConnectorBotAuth`，避免两处复制。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
