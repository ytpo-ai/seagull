# Requirement: REQ-0265_ASSISTANT_DIRECT_MCP_ROUTE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0265 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_MCP_CHANNEL_PLAN](../plan/ROCK_ASSISTANT_MCP_CHANNEL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-13d9ede3-aca5-4388-a81c-1e6ca8a649be |
| 状态 | done |
| 创建日期 | 2026-12-24 |
| 最后更新 | 2026-12-24 |

## 2. 需求描述

### 2.1 背景

专属助理是 Rock 原生会话，LLM 走 cloud-llm-adapter 直连云 `/v1/bots/{agentId}/messages`，但没有对应的 MCP 直连通道。外部 bot 走 rock-relay 的 `botSessionAuth` 鉴权不适用于专属助理。需要一条「connector key + URL 定位 bot、无 relay、无 botSessionAuth」的 MCP 端点。

### 2.2 目标

云端新增 `POST/GET /v1/bots/:agentBotId/mcp`，与 `llm-proxy` 的 `/v1/bots/:agentBotId/messages` 完全对称，供专属助理直连调用其云端 MCP 工具。

### 2.3 验收条件

- [x] `McpAuthContext` 增 `connector-bot` 模式；`resolveConnectorBotAuth` 完成 connector key → employee、URL agentBotId → bot、ownership + active 校验
- [x] `POST /v1/bots/{assistantId}/mcp`（Bearer connector key）`tools/list` 返回专属助理工具集；`tools/call task.update` 可执行
- [x] 既有 `agent-api-key` / `relayed` 两条鉴权路径不回归（jest 全绿）

## 3. 技术方案摘要

- `McpController` 重构：`dispatch` 下沉到 `McpService`，`resolveRelayedAuth` 泛化为 `resolveConnectorBotAuth(connectorKey, agentBotId, mode)`。
- 新增 `McpBotController`（`@Controller('v1/bots')`）承载 `:agentBotId/mcp`。
- `resolveCallTarget` 将 `connector-bot` 映射为 `relayed` 执行上下文（同为 connector-key 鉴权语义）。

### 影响范围

- **后端**：`mcp.types.ts` / `mcp.service.ts` / `mcp.controller.ts` / `mcp-bot.controller.ts`（新增）/ `mcp.module.ts`
- **API**：新增 `POST/GET /v1/bots/:agentBotId/mcp`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0265_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 该路由不经过 rock-llm-relay，也不要求 `botSessionAuth`，鉴权模型与 LLM proxy 一致（connector key + URL 定位）。
