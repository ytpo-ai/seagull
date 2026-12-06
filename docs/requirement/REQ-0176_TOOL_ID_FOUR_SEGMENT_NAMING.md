# Requirement: REQ-0176_TOOL_ID_FOUR_SEGMENT_NAMING

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0176 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN](../plan/TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-00000c9c-9beb-4ff0-9e9a-106db61fad2e |
| 状态 | done |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

工具 `toolId` 现为五段式 `{provider}.{namespace}.{executionChannel}.{toolkit}.{action}`。实际所有工具执行均为服务内 handler 直连，`executionChannel`（`mcp`/`internal`）是历史误标、无实际语义，应从命名与数据模型中彻底删除。

### 2.2 目标

- `toolId` 收敛为四段式 `{provider}.{namespace}.{toolkit}.{action}`。
- 删除 `executionChannel` 概念：命名段、`ParsedToolIdentity.executionChannel`、`inferExecutionChannel`、`Tool`/`Toolkit`/`ToolExecution` schema 字段、`GET /tools/registry` 查询参数与响应字段。
- `toolkitId` 由 `{provider}.{namespace}.{executionChannel}.{toolkit}` 改为 `{provider}.{namespace}.{toolkit}`。
- 24 个既有工具（不含 role）的 `id` 与 `name` 按 Plan 映射表改名为四段式 + 动宾结构去 MCP。

### 2.3 验收条件

- [ ] `parseToolIdentity` 按四段式解析，返回结构不再含 `executionChannel`。
- [ ] 24 个工具 `TOOL_ID__*` 常量值、`name`、含 "MCP" 的 `description` 均已更新为映射表新值。
- [ ] `Tool`/`Toolkit`/`ToolExecution` schema 不再含 `executionChannel` 字段。
- [ ] `GET /tools/registry` 不再接受/返回 `executionChannel`。
- [ ] `isSystemManagementTool` 前缀与 seed 脚本解析逻辑同步为四段式。
- [ ] 相关 spec 通过；`lint`/`typecheck` 通过。

## 3. 技术方案摘要

改造 `tool-identity.util.ts` 的 `parseToolIdentity` 为四段解析；删除 `inferExecutionChannel`；`toolkitId` 去掉中间 executionChannel 段。`builtin-tool-definitions.ts`/`builtin-tool-catalog.ts` 按映射表更新；`tool-registry.service.ts`/`tool-execution.service.ts`/`tool.controller.ts` 移除 `executionChannel` 推导、写入、过滤与查询参数；三个 schema 删除字段。

### 影响范围

- **后端**：`apps/agents` 的 tools 模块 + schemas + scripts/seed。
- **前端**：无 `executionChannel` 引用（已排查），仅确认 `toolkitId` 展示。
- **数据库**：`agent_tools`/`agent_toolkits` 结构变更（见 REQ-0178 清空重建）。
- **API**：`GET /tools/registry` 破坏性删除 `executionChannel`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0176_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

composio 三个工具（slack/gmail/serp）在本需求仅改命名，代码接入保留，后续「MCP 动态接入」Plan 再迁移。
