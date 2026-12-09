# Requirement: REQ-0212_TOOL_BUILTIN_FOR_ALL_BOTS_AND_TASK_UPDATE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0212 |
| 所属 Feature | [Agent Tool](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN](../plan/TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-015801d5-9c5e-473b-ba9d-7dc9ddcbd485 |
| 状态 | done |
| 创建日期 | 2026-12-09 |
| 最后更新 | 2026-12-09 |

## 2. 需求描述

### 2.1 背景

工具管理存在四项问题：展示名沿用 Agent 术语；任务工具缺「更新元信息」能力；「全员默认工具」硬编码在 catalog、页面不可配且被 seed 覆盖；工具执行鉴权依赖 `agent.permissions`，导致「工具已分配但权限没给」的 bot 被拦（`Tool permission denied: missing=task_write`）。

### 2.2 目标

1. `List Agents → List Bots`、`Create Agent → Create Bot`（仅展示名/文案，工具 ID 不变）。
2. 新增 `builtin.work.task.update`（Update Task）：元信息编辑 + 可选状态流转；下线 `builtin.work.task.update-status`。
3. 新增工具 `builtinForAllBots` 属性：工具管理页可勾选，所有 bot 默认可用；运行时动态生效，seed 不覆盖页面设置。
4. 工具执行鉴权收敛为「分配即可用」：删除 `requiredPermissions` 校验，`agent.permissions` 退化为历史字段。

### 2.3 验收条件

- [x] 工具列表显示 `List Bots` / `Create Bot` / `Update Task`，不再出现 `Update Task Status`
- [x] `Update Task` 只传 `title` 时其余字段不变；只传 `status` 时仅做状态流转；`status` 非法或缺 `taskId` 报错且不写数据
- [x] 页面勾选「全员 bot 默认内置」后，未分配该工具的 bot 可直接调用；取消勾选立即被 `Tool not assigned` 拦截
- [x] 重启服务 / 重跑 `seed:builtin-tools` 后页面勾选结果不被覆盖；历史工具 `builtinForAllBots` 字段被一次性回填
- [x] 已分配工具但 `agent.permissions` 缺失的 bot 可直接执行（不再出现 `Tool permission denied`）
- [x] 未分配工具仍报 `Tool not assigned`；intern tier 系统管理工具黑名单、API key scope、bot 活跃态/项目归属校验保持不变

## 3. 技术方案摘要

- 数据层：`agent_tools.builtinForAllBots`（index）+ 历史 `authFree` 兼容回填。
- 运行时：`ToolRegistryService.getBuiltinForAllBotsToolIds()` 为唯一来源，`agent-role.getAllowedToolIds` 与 `mcp.resolveToolIds` 动态合并；`tool-execution.authorizeToolExecution` 读同一字段做分配豁免。
- 任务工具：`TaskToolHandler.update()` 先校验 status、再合并元信息（避免 `workQueueService.update` 的 `|| null` 清空语义）、最后走状态机动作。
- 前端：Tools 页新增「全员内置」徽标与开关；bot 创建/编辑弹窗的「自动赋权」勾选项改为声明文案（payload 不变）。

### 影响范围

- **后端**：`tools/*`（schema/catalog/definitions/registry/execution/dispatcher/task-handler）、`agents/agent-role.service.ts`、`mcp/mcp.service.ts`、`scripts/seed/builtin-tool-seed.ts`
- **前端**：`pages/Tools.tsx`、`types/index.ts`、`components/agents/CreateAgentModal.tsx`、`components/agents/EditAgentModal.tsx`
- **数据**：新增 `agent_tools.builtinForAllBots`；删除 `agent_tools` 中 `builtin.work.task.update-status` 记录；`agent.permissions` 不再参与工具鉴权（不回写、不清理）
- **文档/seed**：`app/data/seed/skills/seagull-bot-rd-worker.md`、`docs/feature/AGENT_TOOL.md`、`docs/guide/TOOL_MANAGEMENT_COMPARISON.MD`
