# Requirement: REQ-0173_TASK_MANAGEMENT_TOOLS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0173 |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md)（跨 [WORK_QUEUE](../feature/WORK_QUEUE.md)） |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

「管理 bot 创建/分配任务」的工具面当前是空白的——`orchestration.*` / `requirement.*` 工具已下线（见 `app/backend/scripts/seed/builtin-tool-seed.ts` 的 `TOOL_IDS_TO_PURGE_ON_SYNC`），工具目录里没有任务创建/查询能力。需在 work-queue 服务之上新增任务管理工具，供管理 bot 调用（鉴权走 REQ-0166~0170 的 project/bot key）。

### 2.2 目标

新增任务管理工具（薄封装 work-queue 服务）：

| 工具 | 作用 |
|------|------|
| `builtin.sys-mg.mcp.task.create` | 创建任务/需求 |
| `builtin.sys-mg.mcp.task.list` | 查询任务列表（按项目/状态/负责人/执行者过滤） |
| `builtin.sys-mg.mcp.task.get` | 查询单条任务详情 |
| `builtin.sys-mg.mcp.task.update-status` | 状态流转（pending/in-progress/bot-completed/awaiting-review/done 等） |

> 本次**不含** assign（分配）/ review（验收）——后续需要再补。

### 2.3 验收条件

- [ ] 4 个工具（create/list/get/update-status）注册进 `agent_tools`，enabled。
- [ ] dispatcher switch 有对应 case，能正确路由到 handler。
- [ ] handler 复用 `work-queue.service.ts` 的 CRUD + 状态流转能力，不另起炉灶。
- [ ] 入参 `inputSchema` 完整（类型/必填/枚举），出参净化。
- [ ] 授权走 REQ-0168 的统一判定（project key → projectId；bot key → agentId → project+role）。

## 3. 技术方案摘要

- `builtin-tool-definitions.ts`：新增 4 个 `TOOL_ID__TASK_*` 常量。
- `builtin-tool-catalog.ts`：`BUILTIN_TOOLS` 增 4 条（`requiredPermissions` 建议 `task_write`/`task_read`）。
- 新增 `TaskToolHandler`（`tools/builtin/task-tool-handler.service.ts`），注入 `WorkQueueService`。
- `tool-execution-dispatcher.service.ts`：switch 增 4 个 case。
- 命名遵循 `{provider}.{namespace}.{executionChannel}.{toolkit}.{action}` = `builtin.sys-mg.mcp.task.*`。

### 影响范围

- **后端**：`builtin-tool-definitions.ts`、`builtin-tool-catalog.ts`、`task-tool-handler.service.ts`（新增）、`tool-execution-dispatcher.service.ts`、`tool.module.ts`。
- **前端**：无（工具经目录自动同步）。
- **数据库**：`agent_tools`（seed 增 4 条）。
- **API**：`POST /api/tools/:id/execute`（复用，鉴权见 REQ-0168）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0173_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0165（项目权限模型）+ REQ-0168（授权统一）完成后方可被管理 bot 正确调用；工具定义本身可并行开发。
- work-queue 现有能力：`create/list/claim/assign/handoff/wake/accept/reject/sweepStalled`（`app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts`），本需求只取 create/list/get/update-status 四类。
