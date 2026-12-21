# Requirement: REQ-0252_MCP_BOT_SESSION_AUTH_SCHEMA

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0252 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-ec3a524c-9c45-4748-8e6e-6bf78e7e2182 |
| 状态 | draft |
| 创建日期 | 2026-12-22 |
| 最后更新 | 2026-12-22 |

## 2. 需求描述

### 2.1 背景

REQ-0246 的原始决策是「`botSessionAuth` 不进工具 schema，仅作为约定参数由 MCP 层剥离」。实践发现：agent 调用工具时第一眼看到的是工具 inputSchema（MCP `tools/list`），而非身份 skill 文案，因此首次调用必然漏传 `botSessionAuth`，触发 relay 403 `bot_session_auth_required`，需试错一次才补上（会话中已实际出现两次该报错：`builtin.work.checkin.create` 与 `builtin.system.tool.show-schema`）。

### 2.2 目标

把 `botSessionAuth` 从「不进 schema 的约定参数」改为「显式暴露在工具 inputSchema 中的可选字段（不 required）」，让 agent 在工具 schema 里直接看到它、按契约传参，避免漏传与试错。本需求修订 REQ-0246 的原始决策。

### 2.3 验收条件

- [ ] MCP `tools/list` 返回的每个 seagull 工具 inputSchema 含 `botSessionAuth` 字段（type string、可空、不在 required）。
- [ ] `builtin.system.tool.show-schema` 返回的工具契约同样含 `botSessionAuth`（与 tools/list 一致）。
- [ ] `callTool` 仍从 `arguments` 剥离 `botSessionAuth`（工具实现/执行校验无感知，现有剥离用例不回归）。
- [ ] agents 模块 jest 全绿。

## 3. 技术方案摘要

- 在 `ToolRegistryService` 新增 private `injectBotSessionAuth(schema)`：向 schema 的 `properties` 注入 `botSessionAuth: { type: 'string', description: '...' }`，不改 `required`。
- `toMcpTool`（MCP `tools/list` 投影）与 `getToolInputContract`（`show-schema` 契约）返回前均调用注入，保证两处一致。
- 注入仅发生在 MCP 投影层；工具存储 schema（`tool.inputSchema`）与工具实现参数保持不变；`mcp.service.stripBotSessionAuth` 剥离逻辑不变。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/tools/tool-registry.service.ts`（注入 + 两个调用点）。
- **前端**：无。
- **数据库**：无（不改工具存储 schema）。
- **API**：MCP `tools/list` 与 `show-schema` 的 inputSchema 结构变化（新增可选字段 `botSessionAuth`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0252_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 本需求修订 REQ-0246 的「不进 schema」决策；REQ-0246 的 `callTool` 剥离逻辑不变。
- 注入的 `botSessionAuth` 字段 description 需明确「非业务参数、仅 MCP 层识别」，避免 agent 误当业务参数填错值。
- 不涉及 rock 仓库（relay 对 `tools/list` 原样透传，不做 schema 重写）。
