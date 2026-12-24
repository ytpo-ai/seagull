# Requirement: REQ-0266_ROCK_ASSISTANT_MCP_CARD

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0266 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_MCP_CHANNEL_PLAN](../plan/ROCK_ASSISTANT_MCP_CHANNEL_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-13d9ede3-aca5-4388-a81c-1e6ca8a649be |
| 状态 | done |
| 创建日期 | 2026-12-24 |
| 最后更新 | 2026-12-24 |

## 2. 需求描述

### 2.1 背景

专属助理需要一条直连云端的 MCP 通道（见 REQ-0265），并需要在 Rock 端提供「启动 MCP 工具」「自动化开启/关闭」两个开关，让用户可以显式控制专属助理的工具可用性与自动派发。

### 2.2 目标

1. `cloud-llm-adapter` 持有专属助理 MCP 挂载能力 + `mcpEnabled` 状态（MCP 是一般云连接能力，不只服务任务编排）。
2. `rock-tasks` 编排轮询按 `autoAssignEnabled` 门控。
3. 专属助理卡片新增两个开关；自动化开启前提 = 已启动 MCP 工具。

### 2.3 验收条件

- [x] 启动 MCP 后新建的编排会话能挂载 `mcp__seagull-assistant__*` 工具
- [x] 自动化关闭 → 不自动派发；开启 + MCP 启动 → 正常派发
- [x] 卡片出现「启动 MCP 工具」「自动化开关」，自动化受 MCP 前置约束；重启后状态保留
- [x] rock 三包 vitest + typecheck + verify-client-ui-i18n 全过

## 3. 技术方案摘要

- `cloud-llm-adapter` 新增 `assistant-mcp.ts`（`buildAssistantMcpConfig` + `mountAssistantMcp`），`RockLlmAdapterService` 增 `isMcpEnabled/setMcpEnabled/restoreMcpEnabled/mountAssistantMcp`，状态持久化 `.rock/assistant-mcp.json`。
- `rock-tasks` 收敛为 `autoAssignEnabled`（持久化 `.rock/assistant.json`），`launchOrchestration` 经 `rockLlmAdapter.mountAssistantMcp(agentCtx)` 挂载，`setAutoAssignEnabled` 校验 `isMcpEnabled`。
- `rock-bot-manager` 卡片聚合 `rockLlmAdapter` + `rockTasks`，对外接口（`getAssistantControl/setAssistantMcpEnabled/setAutoAssignEnabled`）不变。

### 影响范围

- **后端（Rock）**：`cloud-llm-adapter` / `rock-tasks` / `rock-bot-manager`（host）
- **前端（Rock）**：`rock-bot-manager` 的 `BotDetailDrawer` + `RockBotManagerSection` + `locales` + css

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0266_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 交互式专属助理会话（D-035）未挂 MCP，作为后续项。
