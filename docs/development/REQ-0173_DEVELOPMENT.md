# Development: REQ-0173_TASK_MANAGEMENT_TOOLS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0173_DEVELOPMENT |
| 关联 Requirement | [REQ-0173_TASK_MANAGEMENT_TOOLS](../requirement/REQ-0173_TASK_MANAGEMENT_TOOLS.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

新增 4 个任务管理工具（薄封装 work-queue 服务）：`builtin.sys-mg.mcp.task.create/list/get/update-status`。`create` 复用 `WorkQueueService.create`，`list` 复用 `list`（补充 assignee 过滤），`get` 复用 `get`，`update-status` 映射到 `run/markBotCompleted/submit/cancel`（bot 侧生命周期，不含 assign/review）。`requiredPermissions` 采用 `task_write`/`task_read`，授权走 REQ-0168 统一判定。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/tools/builtin-tool-definitions.ts` | 新增 4 个 `TOOL_ID__TASK_*` 常量 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | `BUILTIN_TOOLS` 增 4 条（含 inputSchema） |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts`（新增） | `TaskToolHandler`（注入 `WorkQueueService`） |
| `app/backend/apps/agents/src/modules/tools/tool-execution-dispatcher.service.ts` | switch 增 4 case |
| `app/backend/apps/agents/src/modules/tools/builtin/index.ts` | 导出 `TaskToolHandler` |
| `app/backend/apps/agents/src/modules/tools/tool.module.ts` | 导入 `WorkQueueModule`、注册 `TaskToolHandler` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `list` 增加 assignee 过滤 |
| `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts` | `ListWorkItemsFilter` 增加 `assignee` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_tools`（seed） | 增 4 条任务工具（enabled） |

## 4. 验证结果

- [x] TypeCheck 通过（`nest build agents` + `build:all`）
- [x] 单元测试通过（`tool-execution-dispatcher.service.spec.ts` 等）
- 验证说明：4 工具经目录 seed 自动同步，dispatcher 路由正确。

## 5. 踩坑记录

- `work-queue.list` 原不支持 `assignee` 过滤，需求要求「按负责人过滤」，故补充该字段（`ListWorkItemsFilter` + `list` query）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
