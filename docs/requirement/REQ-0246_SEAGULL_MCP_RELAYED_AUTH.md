# Requirement: REQ-0246_SEAGULL_MCP_RELAYED_AUTH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0246 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-f70edeac-fcce-4a78-a8aa-7d460040d76f |
| 状态 | done |
| 创建日期 | 2026-12-18 |
| 最后更新 | 2026-12-18 |

## 2. 需求描述

### 2.1 背景

MCP 改走 relay 后，seagull `/api/v1/mcp` 会收到 relay 转发的请求（connector key + `x-seagull-*` provenance + 原样的 `arguments`，其中含 `botSessionAuth`）。seagull 需新增 relayed 鉴权模式，并在工具执行前剥离 `botSessionAuth`，让工具实现无感知。

### 2.2 目标

seagull MCP 端点支持 relayed 鉴权（从 `x-seagull-agent-bot-id` 解析 bot），并在 `callTool` 从 `arguments` 剥离 `botSessionAuth`；同时身份 skill 文案让 agent 知道调用工具要带该字段。

### 2.3 验收条件

- [x] relayed 请求（`x-seagull-relayed: true` + connector key）按 `x-seagull-agent-bot-id` 解析 bot 并完成鉴权；非 relayed 请求仍走 agent key 鉴权。
- [x] `callTool` 从 `arguments` 提取并剥离 `botSessionAuth`，工具实现收到的参数不含该字段。
- [x] `bot-identity.util` 渲染的身份 skill：全局 bot 也包含 token 生成步骤 + 「调用工具带 `botSessionAuth`」指令。

## 3. 技术方案摘要

- `mcp.controller.resolveAuth` 增加 relayed 分支：识别 `x-seagull-relayed`，用 connector key 解析 employee + 从 `x-seagull-agent-bot-id` 得 bot（对齐 `llm-proxy` bot 路径鉴权）。
- `mcp.service.callTool`：`arguments` 顶层取 `botSessionAuth` 后删除，其余参数交给 `ToolExecutionService.executeTool`（不重新验签，信任 relay）。

### 影响范围

- **后端**：`mcp.controller.ts`、`mcp.service.ts`、`bot-identity.util.ts`。
- **数据库**：无。
- **API**：MCP 端点鉴权模式扩展。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0246_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- seagull 信任 relay 已验签（connector key + provenance）；`botSessionAuth` 由 MCP 层在 `callTool` 剥离（工具实现无感知）。
- 原决策「`botSessionAuth` 不进工具 schema」已被 REQ-0252 修订：该字段现显式注入到每个工具 inputSchema（可空、不 required），供 agent 按契约传参；`callTool` 剥离逻辑不变。
