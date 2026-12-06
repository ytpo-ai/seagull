# Requirement: REQ-0179_FRONTEND_TOOL_NAMING_ADAPT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0179 |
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

后端工具命名已从五段式 `{provider}.{namespace}.{executionChannel}.{toolkit}.{action}` 收敛为四段式 `{provider}.{namespace}.{toolkit}.{action}`，且 `namespace` 枚举从 `sys-mg/communication/web-retrieval/data-analysis/other` 变更为 `data-gathering/meeting/agent/work/system`（+ composio 临时 `communication`、预留 `project`）。前端存在对五段式与旧 namespace 的硬编码假设，需协同适配。

### 2.2 目标

前端工具管理页与工具权限编辑器对新四段式 toolId 与新 namespace 枚举做适配，保证工具分组、筛选、展示正确。

### 2.3 验收条件

- [ ] `tool-utils.ts` 的 `NAMESPACE_OPTIONS` / `NAMESPACE_ALIAS_MAP` 更新为新 namespace 枚举（`data-gathering/meeting/agent/work/system` + `communication` + 预留 `project`）。
- [ ] `Tools.tsx` 的 `getToolkitValue` 由五段式解析（`parts.length === 5 && parts[3]`）改为四段式解析（`parts.length === 4 && parts[2]`）。
- [ ] 全前端无其他五段式/旧 namespace 硬编码假设（开发时全量排查 `split('.')` 与 namespace 常量）。
- [ ] 前端构建通过（`pnpm run build` 或等价）。

## 3. 技术方案摘要

前端通过 API 获取工具元数据（无硬编码 toolId），但有两处本地解析逻辑需同步：

1. `components/agents/tool-utils.ts`：`NAMESPACE_OPTIONS`（旧 5 项）与 `NAMESPACE_ALIAS_MAP` 改为新枚举。
2. `pages/Tools.tsx`：`getToolkitValue` 中 `getToolKey` 按 `.` 切分后假设 5 段取 `parts[3]`，需改为 4 段取 `parts[2]`（toolkit 段位置前移一位）。

### 影响范围

- **后端**：无。
- **前端**：`components/agents/tool-utils.ts`、`pages/Tools.tsx`（及可能的 `ToolPermissionSetEditor` 相关 namespace 展示）。
- **数据库**：无。
- **API**：无（前端 query 已无 `executionChannel`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0179_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

新 namespace 枚举以 `tool-identity.util.ts` 四段式解析为准；`communication` 为 composio 临时命名空间，Plan B（MCP 动态接入）移除 composio 后该值可下线。
