# Requirement: REQ-0174_SEAGULL_MCP_SERVER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0174 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [SEAGULL_MCP_SERVER_PLAN](../plan/SEAGULL_MCP_SERVER_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-46ff1bda-03f9-4bcc-b209-eee470402b77 |
| 状态 | done |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

Seagull 后端没有真正的 MCP server 端点，外部 agent（dsh/opencode/codex）无法以标准 MCP 协议接入 Seagull 的工具执行链路。

### 2.2 目标

提供对外 MCP 端点 `POST /api/v1/mcp`（Streamable HTTP / JSON-RPC 2.0），支持 **bot key（`sk-agent-*`）与 project key（`sk-proj-*`）双凭证**鉴权，实现 `initialize` / `tools/list` / `tools/call`；内部复用 `ToolExecutionService.executeTool` 工具执行链路。

### 2.3 验收条件

- [ ] `POST /api/v1/mcp` 用 `Authorization: Bearer sk-agent-*` 鉴权（`resolveAgentByKey`），无效/过期/inactive agent 返回 401。
- [ ] `POST /api/v1/mcp` 用 `Authorization: Bearer sk-proj-*` 鉴权（`x-project-api-key-context` → projectId + allowedAgentIds），越权/缺失上下文返回 401/403。
- [ ] `initialize` 返回协议版本协商 + `capabilities: { tools: {} }`。
- [ ] `tools/list`（bot key）返回该 agent `agent.tools ∪ AUTH_FREE_TOOL_IDS`（enabled 工具）的 `{ name, description, inputSchema }`。
- [ ] `tools/list`（project key）返回允许 agent 集合的工具**并集**（去重、仅 enabled）。
- [ ] `tools/call`（bot key）委托 `executeTool(name, agentId, arguments, undefined, { auth: { mode: 'agent-api-key' } })`。
- [ ] `tools/call`（project key）以 `arguments.agentId` 指定目标 agent 并委托 `executeTool(..., { auth: { mode: 'project-api-key', projectId, allowedAgentIds } })`，成功/失败正确映射为 `CallToolResult`（`isError`）。
- [ ] 单测覆盖：双 key 鉴权失败、两种 `tools/list` 工具集合、`tools/call` 成功与工具级失败。

## 3. 技术方案摘要

详见 [技术设计](../technical/SEAGULL_MCP_SERVER_CONTRACT.MD)。

### 影响范围

- **后端**：`apps/agents` 新增 `modules/mcp/`（`McpController` + `McpService` + module），注册进 `app.module.ts`。
- **前端**：无。
- **数据库**：无。
- **API**：新增 `POST /api/v1/mcp`（网关 `GatewayAuthGuard` 鉴权，`resolveTarget` 需新增 `/api/v1/mcp` → agents）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0174_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 纯 JSON 响应起步；batch / SSE / resources / prompts / 分页游标不在本版。
- 工具 `name` 用 `canonicalId || id`（含 `.`/`-`），`tools/call` 原样回查。
