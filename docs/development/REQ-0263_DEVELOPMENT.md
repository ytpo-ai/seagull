# Development: REQ-0263_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0263_DEVELOPMENT |
| 关联 Requirement | [REQ-0263](../requirement/REQ-0263_SEAGULL_WORK_DETAIL_PAGE.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d56bf8408ffe9BFnCTlAZHoYCI |
| 开发日期 | 2026-12-25 |
| 状态 | 已完成 |

## 2. 实现摘要

落地 PLAN-0307 / REQ-0263 的 Seagull 工作队列详情页重构，并打通任务 ↔ bot 执行会话关联：

- **后端 history 操作后状态**：`WorkItemHistoryEntry` 新增 `status?: WorkItemStatus`；`create` / `run` / `transition` / `block` / `unblock` / `sweepStalled` 全部 history 写入点补齐 `status`（操作后状态），旧数据兼容（缺省可选）。
- **后端执行会话端点**：新增 `WorkQueueService.listTaskSessions(taskId)` 与 `GET /work-queue/:id/sessions`，按 `taskId + scenario=task-execution` 查询 `connector_sessions`，按 `createdAt` 倒序返回 `{ sessionId, agentId, status, createdAt, updatedAt }`。
- **Gateway DTO**：`connector-gateway.service.toTaskDto` 透出 `number` / `tags` / `history`（逐条映射 `from/to/action/at/source/actorType/actorId/note/status`），供 Rock 任务面板复用。
- **前端详情抽屉**：`TaskDetailModal` 重构为双 tab（基础信息 / 状态跟踪），`Sheet` 宽 `max-w-[50vw]`，header title 为 `item.number || item.id`；基础信息包含字段网格、标题、描述、关联技能、操作按钮、子任务、执行会话（`listSessions`，支持跳转 `/agents/:agentId/sessions/:sessionId` 与复制 sessionId）；状态跟踪展示「人/bot 操作｜操作后状态｜时间｜备注」时间线，移除「Agent 工具回传事件」及 `events`/`listEvents` 加载逻辑。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItemHistoryEntry` 新增 `status?: WorkItemStatus`（操作后状态；旧数据缺失兼容） |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | 所有 history 写入点补齐 `status`；新增 `listTaskSessions(taskId)`（查询 `connector_sessions` 任务执行会话并映射返回） |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.controller.ts` | 新增 `GET /work-queue/:id/sessions` 路由 |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `toTaskDto` 入参类型补 `number?/tags?/history?`，DTO 透出 `number`、`tags`、`history`（含 `status`） |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/workQueueService.ts` | `WorkItemHistoryEntry` 补 `status?`（及 `source/actorType/actorId/note` 可选审计字段）；新增 `TaskSession` 接口与 `listSessions(id)` |
| `app/frontend/src/pages/WorkQueue.tsx` | 重构 `TaskDetailModal`：双 tab、抽屉 `max-w-[50vw]`、header 任务编号、基础信息字段网格 + 标题/描述/技能/操作/子任务/执行会话、状态跟踪时间线（含操作后状态，兼容旧 history 推断）；移除 `events`/`listEvents`/`WorkItemEvent` 相关逻辑 |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 补齐 create/run/transition/block/unblock/sweepStalled 的 `history.status` 断言；新增 `listTaskSessions` 查询条件与映射用例 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.controller.spec.ts`（新增） | `GET :id/sessions` 委托 `listTaskSessions` 用例 |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.spec.ts` | 新增 `toTaskDto` 透出 `number/tags/history`（含 `status`）用例 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `work_items.history[].status` | 新增可选字段（枚举同 `WorkItem.status`）；旧数据无该字段，读取方缺失时降级展示（`—` 或按 action 推断） |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过（单测 + 构建）
- 验证说明：
  - 后端 Jest：`work-queue.service.spec.ts`、`work-queue.controller.spec.ts`、`connector-gateway.service.spec.ts` 共 3 套件 / 77 用例全绿。
  - 后端 ESLint：改动文件无告警；`nest build agents` 构建通过。
  - 前端：`pnpm build`（`tsc && vite build`）通过。

## 5. 踩坑记录

- 会话跳转映射：`connector_session.sessionId` 是外部执行器（Rock/DSH 等）会话 id，与 Seagull runtime session 的 `/agents/runtime/sessions/:sessionId` 并非同一 id 空间；详情页按 plan 要求提供 `/agents/:agentId/sessions/:sessionId` 跳转入口，同时展示并支持复制 sessionId 作为降级路径。
- 旧 history 无 `status`：前端 `historyStatusOf` 对明确 action（created/claimed/submitted/bot-completed/accepted/rejected/continued/cancelled/stalled-reassign）按语义推断，其余动作（assigned/handoff/blocked/unblocked）展示 `—`，避免误判操作后状态。
- 后端测试 helper 的 `connectorSessionModel` 原先只有 `countDocuments`，新增 `listTaskSessions` 需要 `find().sort().lean().exec()` 链，已扩展 mock 工厂并新增专门的查询条件断言用例。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
