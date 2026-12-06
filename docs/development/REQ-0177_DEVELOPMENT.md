# Development: REQ-0177_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0177_DEVELOPMENT |
| 关联 Requirement | [REQ-0177](../requirement/REQ-0177_AGENT_ROLE_TOOLS_RESTORE.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN](../plan/TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-00000c9c-9beb-4ff0-9e9a-106db61fad2e |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

从 commit `e3975cdd`（2026-11-20 删除）恢复 `AgentRoleToolHandler` 及 `agent-role` 的 list/create/update/delete 四个读写工具，按新四段式命名 `builtin.agent.role.*` 重新纳入。底层 `/agents/roles` REST 端点仍在，无需改 `AgentRole` schema/service。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `modules/tools/builtin/agent-role-tool-handler.service.ts` | 从 git 历史恢复（179 行），含 `normalizeRoleMcpPayload` 与四方法，经 `InternalApiClient.callAgentsApi` 调 `/agents/roles` |
| `modules/tools/builtin/index.ts` | 导出 `AgentRoleToolHandler` |
| `modules/tools/tool.module.ts` | import + `providers`/`exports` 注册 |
| `modules/tools/tool-execution-dispatcher.service.ts` | import + 构造函数注入 + 4 个 `case` 分发 |
| `modules/tools/builtin-tool-definitions.ts` | 新增 4 个 `TOOL_ID__AGENT_ROLE_*` 常量 |
| `modules/tools/builtin-tool-catalog.ts` | 新增 4 个工具定义（权限 `agent_role_registry_read/write`） |

### 前端

无改动。

### 数据库 / Schema

无 schema 变更（role 工具随 seed 注册到 `agent_tools`）。

## 4. 验证结果

- [x] 单元测试通过（tools 模块，dispatcher spec 通过）
- [x] TypeCheck 通过
- [x] 功能验证通过（seed 脚本类型检查通过）

## 5. 踩坑记录

- 恢复时需同时同步 dispatcher 的构造函数与 spec：dispatcher spec 原本已缺 `taskToolHandler` 参数（历史遗留），恢复 role handler 后又新增 `agentRoleToolHandler` 参数，spec 需一并补齐，否则构造参数错位。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
