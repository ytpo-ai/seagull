# Requirement: REQ-0177_AGENT_ROLE_TOOLS_RESTORE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0177 |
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

commit `e3975cdd`（2026-11-20）删除了 `agent-role` 的 list/create/update/delete 四个工具及 `AgentRoleToolHandler`。但 `AgentRole` 实体、`agent-role.service.ts`、`/agents/roles` REST 端点仍在，角色管理能力应恢复并以新四段式命名重新纳入。

### 2.2 目标

恢复 4 个 role 工具（按新命名）：

| 新 toolId | name | action |
|---|---|---|
| `builtin.agent.role.list` | List Roles | list |
| `builtin.agent.role.create` | Create Role | create |
| `builtin.agent.role.update` | Update Role | update |
| `builtin.agent.role.delete` | Delete Role | delete |

### 2.3 验收条件

- [ ] `AgentRoleToolHandler`（list/create/update/delete 四方法）从 git 历史恢复并通过 `InternalApiClient.callAgentsApi` 调 `/agents/roles`。
- [ ] 4 个工具定义（含权限 `agent_role_registry_read`/`agent_role_registry_write`）加入 `builtin-tool-definitions.ts` 与 `builtin-tool-catalog.ts`。
- [ ] `tool-execution-dispatcher.service.ts` 增加 4 个 case；`tool.module.ts`/`builtin/index.ts` 注册 handler。
- [ ] 4 个工具可被 seed 正常注册并执行。

## 3. 技术方案摘要

从 `e3975cdd` 取回 `agent-role-tool-handler.service.ts` 实现（179 行，含 `normalizeRoleMcpPayload` 与四方法）；按新 toolId 定义工具；dispatcher 增加 case 分发到 handler；module 完成 provider 注册。

### 影响范围

- **后端**：`tools/builtin`（handler + index）、`tool-execution-dispatcher.service.ts`、`tool.module.ts`、`builtin-tool-definitions.ts`、`builtin-tool-catalog.ts`。
- **前端**：无。
- **数据库**：role 工具随 seed 注册到 `agent_tools`。
- **API**：无新增端点（复用既有 `/agents/roles`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0177_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

恢复不涉及 `AgentRole` schema / service 改动，仅恢复工具接入层。
