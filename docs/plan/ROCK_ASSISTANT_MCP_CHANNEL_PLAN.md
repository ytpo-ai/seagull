# Plan: ROCK_ASSISTANT_MCP_CHANNEL_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0308 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-13d9ede3-aca5-4388-a81c-1e6ca8a649be |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-12-24 |

## 2. 背景

PLAN-0306 的专属助理任务编排，云端把工具（`builtin.agent.bot.list` / `builtin.work.task.update` 等）赋给了 `role-human-exclusive-assistant`，但**专属助理是 Rock 原生会话**（LLM 走 cloud-llm-adapter → `/v1/bots/{agentId}/messages`），没有对应的 MCP 通道；外部 bot 走 rock-relay 的 `botSessionAuth` 鉴权又不适用于它。结果编排会话空转、任务卡 `pending`。需要打通专属助理**直连云端**的 MCP 通道，并加 UI 开关控制。

## 3. 目标

1. 云端新增 `POST/GET /v1/bots/:agentBotId/mcp`，connector key + URL 定位 bot，无 relay、无 `botSessionAuth`，与 LLM proxy 对称。
2. Rock `cloud-llm-adapter` 持有专属助理 MCP 挂载能力 + `mcpEnabled` 状态（MCP 是一般云连接能力，不只服务任务编排）。
3. Rock 专属助理卡片新增「启动 MCP 工具」「自动化开启/关闭」两个开关；自动化开启前提 = 已启动 MCP 工具。
4. `rock-tasks` 编排轮询按 `autoAssignEnabled` 门控自动派发。

## 4. 执行步骤

1. 云端：`McpAuthContext` 增 `connector-bot` 模式；新增 `McpBotController`（`/v1/bots/:agentBotId/mcp`）；`McpService` 提取 `resolveConnectorBotAuth` + `dispatch`。
2. Rock：`cloud-llm-adapter` 新增 `assistant-mcp`（`buildAssistantMcpConfig` + `mountAssistantMcp`），`ctx.rockLlmAdapter` 增 `isMcpEnabled/setMcpEnabled/mountAssistantMcp`，状态持久化到 `.rock/assistant-mcp.json`。
3. Rock：`rock-tasks` 收敛为 `autoAssignEnabled` + 编排门控；`launchOrchestration` 经 `rockLlmAdapter.mountAssistantMcp` 挂载；`setAutoAssignEnabled` 校验 `isMcpEnabled`。
4. Rock：`rock-bot-manager` 卡片聚合两个服务，渲染「启动 MCP 工具」「自动化开关」两个 Switch。
5. 两端测试 + typecheck + i18n 校验，提交并合入 `development`。

## 5. 文件级实施指导

| 文件（新增/修改） | 改动要点 | 关键接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/modules/mcp/mcp.types.ts` | `McpAuthContext` 增第三分支 | `{ mode: 'connector-bot'; agentId; employeeId; connectorClientId }` | 类型编译通过 |
| `app/backend/apps/agents/src/modules/mcp/mcp.service.ts` | 注入 `ConnectorClientService`/`SeatClaimService`；新增 `resolveConnectorBotAuth` + `dispatch`；`resolveCallTarget` 将 `connector-bot` 映射为 `relayed` 执行上下文 | `resolveConnectorBotAuth(connectorKey, agentBotId, mode)` → `McpAuthContext` | jest 全绿 |
| `app/backend/apps/agents/src/modules/mcp/mcp-bot.controller.ts`（新增） | `@Controller('v1/bots')`，`POST/GET :agentBotId/mcp` | 与 `llm-proxy` 的 `messagesForBot` 对称，无 `x-seagull-relayed`/botSessionAuth | `tools/list` 返回专属助理工具集 |
| `app/backend/apps/agents/src/modules/mcp/mcp.module.ts` | 注册 `McpBotController` | — | 启动无报错 |
| `rock/packages/rock/cloud-llm-adapter/src/assistant-mcp.ts`（新增） | `buildAssistantMcpConfig` + `mountAssistantMcp` | `mountAssistantMcp(agentCtx, config)` 经 `agentCtx.plugin(McpClient, config)` | 挂载后会话可见 `mcp__seagull-assistant__*` |
| `rock/packages/rock/cloud-llm-adapter/src/index.ts` | `RockLlmAdapterService` 增 `mcpEnabled` + `isMcpEnabled/setMcpEnabled/restoreMcpEnabled/mountAssistantMcp`；状态持久化 `.rock/assistant-mcp.json` | `ctx.rockLlmAdapter.mountAssistantMcp(agentCtx)` | 开关可切换、重启保留 |
| `rock/packages/rock/rock-tasks/src/index.ts` | 收敛为 `autoAssignEnabled`；`launchOrchestration` 改调 `rockLlmAdapter.mountAssistantMcp`；`setAutoAssignEnabled` 校验 `isMcpEnabled` | `getAutoAssignEnabled/setAutoAssignEnabled` | 自动化关 → 不派发；开 + MCP 启动 → 正常派发 |
| `rock/packages/rock/rock-bot-manager/src/index.ts` + `client/*` | 卡片聚合 `rockLlmAdapter` + `rockTasks`；`BotDetailDrawer` 渲染两个 Switch | `getAssistantControl/setAssistantMcpEnabled/setAutoAssignEnabled` | 卡片出现两个开关，自动化受 MCP 前置约束 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0265 | 云端 `/v1/bots/:agentBotId/mcp` 路由（connector key + URL 定位，无 relay/botSessionAuth） | [链接](../requirement/REQ-0265_ASSISTANT_DIRECT_MCP_ROUTE.md) | done |
| REQ-0266 | Rock 专属助理 MCP 接线 + 卡片「启动 MCP / 自动化开关」+ 编排门控 | [链接](../requirement/REQ-0266_ROCK_ASSISTANT_MCP_CARD.md) | done |

## 7. 关键影响点

- **后端**：`McpService` 新增 `ConnectorClientService`/`SeatClaimService` 注入；`McpController` 重构为复用 `mcpService.dispatch`。
- **前端**：`BotDetailDrawer` 对 `source === 'assistant'` 新增两个 Switch。
- **API**：新增 `POST/GET /v1/bots/:agentBotId/mcp`；既有 `agent-api-key` / `relayed` 两条 MCP 鉴权路径不变。
- **数据库**：无 schema 变更。

## 8. 风险与依赖

- Rock 侧 MCP 客户端需运行时动态解析 `assistantId`/`baseUrl`/`connectorKey`，故放在 `cloud-llm-adapter`（已持有解析闭包），静态 `dsh-mcp-client` 写死 URL 不可行。
- 交互式专属助理会话（D-035，经 `uiWorkspace.startSession`）尚未挂 MCP，作为后续项。
