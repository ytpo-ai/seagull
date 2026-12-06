# Requirement: REQ-0058

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0058 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列详情） |
| 所属 Plan | [TASK_QUEUE_INTERACTION_EVENT_PLAN](../plan/TASK_QUEUE_INTERACTION_EVENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-progress |
| 创建日期 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

agent 工具（Codex/Pi）执行时经 rock `gateway-reporter` 把 `tool.call/tool.result` 等事件上报 seagull，但 `connector_sessions` / `connector_events` 无 `taskId`，事件无法回链到具体任务条目，任务详情看不到回传事件记录。

### 2.2 目标

1. 事件→任务关联：`connector_sessions` 与 `connector_events` 增加 `taskId`；rock 注册会话时透传 taskId；事件入库时戳 taskId。
2. seagull 任务条目详情展示 agent 工具回传事件记录（`tool.*` / `step.*` / `run.complete` / `llm.usage`）。
3. 新增 `GET /work-queue/:id/events` 端点按 taskId 查询事件。

## 3. 验收条件

- [ ] rock `registerSession` 携带 taskId，`connector_sessions.taskId` 落库
- [ ] `connector_events.taskId` 入库（来自 session）
- [ ] `GET /work-queue/:id/events` 返回该任务的事件（时间升序）
- [ ] seagull 任务详情展示回传事件记录

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../schemas/connector-session.schema.ts` | 新增 `taskId` |
| `app/backend/.../schemas/connector-event.schema.ts` | 新增 `taskId` |
| `app/backend/.../connectors/connector-session.service.ts` | `registerSession` 支持 taskId |
| `app/backend/.../connectors/gateway/connector-gateway.{controller,service}.ts` | 透传 taskId |
| `app/backend/.../connectors/connector-event.service.ts` | 入库戳 taskId |
| `app/backend/.../work-queue/` | 新增 `GET /:id/events` |
| `workspace/rock/.../rock-tasks/src/index.ts` | `registerSession` 带 taskId |
| `app/frontend/src/services/workQueueService.ts` | 新增 `listEvents(id)` |
| `app/frontend/src/pages/WorkQueue.tsx` | 任务详情视图 + 事件列表 |

## 5. Fix 记录

（暂无）
