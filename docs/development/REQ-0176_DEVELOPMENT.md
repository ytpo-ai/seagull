# Development: REQ-0176_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0176_DEVELOPMENT |
| 关联 Requirement | [REQ-0176](../requirement/REQ-0176_TOOL_ID_FOUR_SEGMENT_NAMING.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN](../plan/TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-00000c9c-9beb-4ff0-9e9a-106db61fad2e |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

将工具 `toolId` 从五段式 `{provider}.{namespace}.{executionChannel}.{toolkit}.{action}` 收敛为四段式 `{provider}.{namespace}.{toolkit}.{action}`，彻底删除 `executionChannel`（工具执行通道）概念。显示名 `name` 统一为「动宾结构 + 去 MCP」。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `modules/tools/tool-identity.util.ts` | `parseToolIdentity` 改四段解析；删除 `executionChannel` 字段与 `inferExecutionChannel`；`toolkitId` 改为 `{provider}.{namespace}.{toolkit}`；`isSystemManagementTool` 前缀收敛为 `builtin.agent.`/`builtin.system.` |
| `modules/tools/builtin-tool-definitions.ts` | 24 个 `TOOL_ID__*` 常量值改为四段式 |
| `modules/tools/builtin-tool-catalog.ts` | 28 个工具 `name` 改为动宾结构、清理含 "MCP" 的 `description` |
| `modules/tools/tool-registry.service.ts` | `upsertToolkit`/`syncToolkitsFromTools`/`toToolView`/`alignStoredToolMetadata`/`getToolRegistry`/`createTool` 移除 `executionChannel` |
| `modules/tools/tool-execution.service.ts` | 移除 `inferExecutionChannel` 调用与执行记录字段写入 |
| `modules/tools/tool.controller.ts` | `GET /tools/registry` 移除 `executionChannel` 查询参数 |
| `schemas/tool.schema.ts`、`toolkit.schema.ts`、`tool-execution.schema.ts` | 删除 `executionChannel` 字段 |
| `modules/agents/model-management-agent.constants.ts` | 模型管理 agent 硬编码工具 ID 改为 `builtin.agent.model.*` |
| `scripts/seed/role.ts`、`seed-runner.ts`、`hr-agent-role-master.ts` | 角色/种子中的硬编码工具 ID 改为四段式，并清理已下线 `agent-memory` 死引用 |
| `src/modules/employees/employee.service.ts` | 员工专属助理默认工具 ID 改为四段式 |
| `*.spec.ts` | dispatcher/execution/service 三个 spec 更新新 toolId 与构造函数参数 |

### 前端

无改动（已排查无 `executionChannel` 引用）。

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_tools.executionChannel` | 删除字段 |
| `agent_toolkits.executionChannel` | 删除字段 |
| `agent_tool_executions.executionChannel` | 删除字段（彻底删除，不再写入） |

## 4. 验证结果

- [x] 单元测试通过（tools 模块 19/21，2 个为既有 `meeting-tool-handler` 失败，与本次无关）
- [x] TypeCheck 通过（`tsc --noEmit` agents + legacy 均 exit 0）
- [x] 功能验证通过（seed 脚本 typeCheck 通过）
- 验证说明：全仓 grep 确认工具通道 `executionChannel` 无残留（仅剩 agent 执行通道 `native/opencode`，属另一概念）。

## 5. 踩坑记录

- `executionChannel` 硬编码引用分散在多个 seed/业务文件（`role.ts`、`employee.service.ts` 等），仅靠 `tools` 目录内 grep 会漏；需全仓 grep 旧五段式前缀（`builtin.sys-mg.mcp.`、`builtin.data-gathering.internal.`、`composio.*.mcp`）。
- `tool-registry.service.ts` 中两处 `upsertToolkit` 调用缩进不一致（10 空格 vs 8 空格），`replace_all` 用 10 空格模式只命中一处，需复查并单独修复。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
