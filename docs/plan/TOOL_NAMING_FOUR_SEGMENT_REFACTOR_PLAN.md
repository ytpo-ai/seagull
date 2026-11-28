# Plan: TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0278 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-00000c9c-9beb-4ff0-9e9a-106db61fad2e |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-29 |

## 2. 背景

当前内置工具 `toolId` 采用五段式 `{provider}.{namespace}.{executionChannel}.{toolkit}.{action}`。经梳理确认：所有工具的实际执行链路均为服务内 handler 直连（内部 handler 或内部 HTTP API / Composio SDK），**无任何工具真正走 MCP 协议**，`executionChannel` 段（`mcp`/`internal`）是历史误标、无实际语义价值。

同时，历史 commit `e3975cdd`（2026-11-20）因「角色不再参与工具授权」连带删除了 `agent-role` 的 4 个读写工具；但 `AgentRole` 实体与 `/agents/roles` REST 端点仍在，角色管理能力应恢复。

因此本 Plan 将工具命名收敛为四段式 `{provider}.{namespace}.{toolkit}.{action}`，彻底删除 `executionChannel` 概念，并恢复 role 工具，配套「清空重建」数据迁移。

## 3. 目标

1. 工具 `toolId` 从五段式收敛为四段式 `{provider}.{namespace}.{toolkit}.{action}`。
2. 彻底删除 `executionChannel`（命名段、`ParsedToolIdentity`/`inferExecutionChannel`、`Tool`/`Toolkit`/`ToolExecution` schema 字段、`GET /tools/registry` 查询参数与响应字段）。
3. 规范化显示名 `name` 为「动宾结构 + 去 MCP」。
4. 恢复 `agent-role` 的 4 个读写工具（list/create/update/delete）。
5. 通过「清空重建」迁移：删除全部旧工具与工具集数据，seed 以新 ID 重新导入（`agents.tools[]` 绑定由人工手动编辑）。

## 4. 执行步骤

1. [ ] 改造 [tool-identity.util.ts](../../app/backend/apps/agents/src/modules/tools/tool-identity.util.ts)：四段解析、删 `executionChannel`/`inferExecutionChannel`、`toolkitId` 改为 `{provider}.{namespace}.{toolkit}`、`isSystemManagementTool` 新前缀。
2. [ ] 改造 [builtin-tool-definitions.ts](../../app/backend/apps/agents/src/modules/tools/builtin-tool-definitions.ts) 与 [builtin-tool-catalog.ts](../../app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts)：28 个工具 ID/name/description。
3. [ ] 恢复 agent-role 工具链路（从 `e3975cdd` 取回 handler + dispatcher case + module/index 注册）。
4. [ ] 改造 `tool-registry.service.ts` / `tool-execution.service.ts` / `tool.controller.ts`：删 `executionChannel` 字段、过滤与查询参数。
5. [ ] 删除 `tool.schema.ts` / `toolkit.schema.ts` / `tool-execution.schema.ts` 的 `executionChannel` 字段。
6. [ ] 同步 [builtin-tool-seed.ts](../../app/backend/scripts/seed/builtin-tool-seed.ts) 的四段解析与字段。
7. [ ] 编写「清空重建」迁移脚本：删旧工具/工具集数据 → seed 重新导入。
8. [ ] 更新相关 spec 与 `docs/api/agents-api.md`、`docs/guide/TOOL_MANAGEMENT_COMPARISON.MD`。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0176 | 工具 ID 四段式命名规范化 + 删除 executionChannel | [链接](../requirement/REQ-0176_TOOL_ID_FOUR_SEGMENT_NAMING.md) | done |
| REQ-0177 | 恢复 agent-role 读写工具（4 个） | [链接](../requirement/REQ-0177_AGENT_ROLE_TOOLS_RESTORE.md) | done |
| REQ-0178 | 工具数据清空重建迁移脚本 | [链接](../requirement/REQ-0178_TOOL_DATA_REBUILD_MIGRATION.md) | done |
| REQ-0179 | 前端 UI 协同修改（四段式 + 新 namespace 枚举适配） | [链接](../requirement/REQ-0179_FRONTEND_TOOL_NAMING_ADAPT.md) | draft |

## 6. 关键影响点

- **后端**：`apps/agents` 的 `tools` 模块（identity/catalog/definitions/registry/execution/dispatcher/controller）、`schemas`、`scripts/seed`。
- **前端**：已排查无 `executionChannel` 引用，预计仅需确认 `toolkitId` 展示不受影响。
- **数据库**：`agent_tools`、`agent_toolkits` 清空重建；`agents.tools[]` 绑定人工编辑；`agent_tool_executions` 历史记录保留。
- **API**：`GET /tools/registry` 删除 `executionChannel` 查询参数与响应字段（破坏性变更）。
- **文档**：`docs/api/agents-api.md`、`docs/guide/TOOL_MANAGEMENT_COMPARISON.MD`、feature 追溯表。

## 7. 风险与依赖

- 清空重建会删除 `agent_tools`/`agent_toolkits` 既有数据，需在低峰执行并确认无运行时依赖旧 ID 的绑定（`agents.tools[]` 由人工重建）。
- `isSystemManagementTool`、seed 脚本、部分 prompt 含硬编码前缀/ID，需逐一排查避免鉴权/路由失效。
- composio 三个工具（slack/gmail/serp）在本 Plan 仅改命名、保留代码接入，待后续「MCP 动态接入」Plan 再迁移移除。

## 8. 备注

28 工具四段式命名映射（含恢复的 role 4 个）：

| 现状 toolId | 新 toolId | 新 name |
|---|---|---|
| `builtin.data-gathering.internal.web.search-exa` | `builtin.data-gathering.web.search` | Search Web (Exa) |
| `builtin.data-gathering.internal.web.fetch` | `builtin.data-gathering.web.fetch` | Fetch Web Page |
| `builtin.data-gathering.internal.content.extract` | `builtin.data-gathering.content.extract` | Extract Content |
| `builtin.sys-mg.mcp.inner-message.create` | `builtin.work.message.create` | Send Internal Message |
| `builtin.sys-mg.mcp.tool-schema.get` | `builtin.system.tool.show-schema` | Get Tool Schema |
| `builtin.sys-mg.mcp.audit.list` | `builtin.system.audit.list` | List Operation Logs |
| `builtin.sys-mg.mcp.agent.list` | `builtin.agent.bot.list` | List Agents |
| `builtin.sys-mg.mcp.agent.create` | `builtin.agent.bot.create` | Create Agent |
| `builtin.sys-mg.mcp.agent-model.list` | `builtin.agent.model.list` | List Models |
| `builtin.sys-mg.mcp.agent-model.create` | `builtin.agent.model.create` | Create Model |
| `builtin.sys-mg.mcp.agent-skill.list` | `builtin.agent.skill.list` | List Skills |
| `builtin.sys-mg.mcp.agent-skill.create` | `builtin.agent.skill.create` | Create Skill |
| `builtin.sys-mg.mcp.agent-role.list`(恢复) | `builtin.agent.role.list` | List Roles |
| `builtin.sys-mg.mcp.agent-role.create`(恢复) | `builtin.agent.role.create` | Create Role |
| `builtin.sys-mg.mcp.agent-role.update`(恢复) | `builtin.agent.role.update` | Update Role |
| `builtin.sys-mg.mcp.agent-role.delete`(恢复) | `builtin.agent.role.delete` | Delete Role |
| `builtin.sys-mg.mcp.meeting.list` | `builtin.meeting.meeting.list` | List Meetings |
| `builtin.sys-mg.mcp.meeting.get` | `builtin.meeting.meeting.show` | Get Meeting Detail |
| `builtin.sys-mg.mcp.meeting.create-message` | `builtin.meeting.meeting.send-message` | Send Meeting Message |
| `builtin.sys-mg.mcp.meeting.update-status` | `builtin.meeting.meeting.update-status` | Update Meeting Status |
| `builtin.sys-mg.mcp.meeting.save-summary` | `builtin.meeting.meeting.save-summary` | Save Meeting Summary |
| `builtin.sys-mg.mcp.task.create` | `builtin.work.task.create` | Create Task |
| `builtin.sys-mg.mcp.task.list` | `builtin.work.task.list` | List Tasks |
| `builtin.sys-mg.mcp.task.get` | `builtin.work.task.show` | Get Task |
| `builtin.sys-mg.mcp.task.update-status` | `builtin.work.task.update-status` | Update Task Status |
| `composio.web-retrieval.mcp.web-search.serp` | `composio.data-gathering.web.search` | Search Web (SERP) |
| `composio.communication.mcp.slack.send-message` | `composio.communication.slack.send` | Send Slack Message |
| `composio.communication.mcp.gmail.send-email` | `composio.communication.gmail.send` | Send Gmail Email |
