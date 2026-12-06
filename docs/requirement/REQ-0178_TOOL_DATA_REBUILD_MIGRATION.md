# Requirement: REQ-0178_TOOL_DATA_REBUILD_MIGRATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0178 |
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

工具 `toolId` 改为四段式后，`agent_tools` 中旧 ID 记录与 `agent_toolkits` 中旧工具集不再匹配代码定义。用户决策采用「清空重建」：删除所有已有工具与工具集数据，通过 seed 以新 ID 重新导入，`agents.tools[]` 绑定由用户手动编辑。

### 2.2 目标

提供一次性迁移脚本：删除 `agent_tools` / `agent_toolkits` 全部数据（保留 `agent_tool_executions` 历史记录），随后触发 `seedBuiltinTools()` 以新 ID 重新导入 28 个工具。

### 2.3 验收条件

- [ ] 迁移脚本可删除 `agent_tools`、`agent_toolkits` 全部文档。
- [ ] 迁移脚本触发 seed 后，28 个工具以新四段式 ID 落库，工具集按 `{provider}.{namespace}.{toolkit}` 重算。
- [ ] `agent_tool_executions` 历史记录不受影响。
- [ ] 脚本可重复执行且幂等（先删后 seed）。

## 3. 技术方案摘要

新增 seed 脚本（或扩展 [builtin-tool-seed.ts](../../app/backend/scripts/seed/builtin-tool-seed.ts)）增加「清空重建」模式：`deleteMany({})` 于 `agent_tools` / `agent_toolkits`，随后调用 `seedBuiltinTools('sync')`。绑定关系不自动迁移，由人工在界面重配。

### 影响范围

- **后端**：`scripts/seed`。
- **前端**：无。
- **数据库**：`agent_tools`、`agent_toolkits` 清空重建；`agents.tools[]` 人工编辑；`agent_tool_executions` 保留。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0178_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

执行前需确认无运行时依赖旧 ID 的绑定；`agents.tools[]` 由用户手动重建。
