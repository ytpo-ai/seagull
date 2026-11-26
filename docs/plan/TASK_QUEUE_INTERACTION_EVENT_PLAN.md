# 任务队列交互优化 + Agent 工具事件回传

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0219 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) / [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | — |
| 优先级 | — |
| 创建日期 | 2026-11-16 |

## 1. 背景

任务队列当前交互较粗：状态机保留 `accepted/rejected` 两个独立终态，无「继续执行」动作；任务条目无详情视图，看不到 agent 工具（Codex/Pi 等）执行时回传的工具调用事件。需要：

1. 按产品真相源 `docs/product/ENUMS_AND_STATES.md` §12 收敛 task item 状态机。
2. 按状态设计 seagull 与 rock 两端的交互。
3. 打通 agent 工具事件 → seagull 的 taskId 关联，在 seagull 任务条目详情中展示回传事件记录。
4. rock 端本地持久化并展示 agent tool 工作记录。

## 2. 目标状态机（收敛后）

```
task:  pending → in-progress → awaiting-review ──┬→ done（resolution: accepted | rejected）
                                                  └→ continue（需继续）→ 回到 in-progress
```

- 移除 `accepted` / `rejected` 独立终态，统一为 `done`，新增 `resolution` 字段区分「验收通过 / 驳回」（两者均为完成）。
- 新增 `continue` 动作：`awaiting-review → in-progress`（history action = `continued`）。
- `blocked` 保留为旁路状态（决策已确认）。
- `requirement` 保留 `planning / planned`（需求仍需规划拆解），其 `done` 判定从「全部子任务 accepted」改为「全部子任务 done」。

## 3. 执行步骤

### REQ-1 — 状态收敛 + 按状态交互（seagull + rock）

- **后端**（`app/backend/apps/agents/src/`）
  - `schemas/work-item.schema.ts`：收敛 `WorkItemStatus`（移除 `accepted/rejected`），新增 `resolution?: 'accepted' | 'rejected'`。
  - `modules/work-queue/contracts/work-item.types.ts`：更新 `WORK_ITEM_TRANSITIONS`，`awaiting-review` 可迁 `done`（accept/reject）与 `in-progress`（continue）；新增 `WorkItemAction = 'continued'`。
  - `modules/work-queue/work-queue.service.ts`：`accept()`/`reject()` 迁 `done` 并写 `resolution`；新增 `continue()`；`run()` 可执行集移除 `rejected`；`recomputeRequirementDone()` 判定改 `$ne: 'done'`；`listForEmployee` 默认状态集收敛。
  - `modules/work-queue/work-queue.controller.ts`：新增 `POST :id/continue`。
- **seagull 前端**（`app/frontend/src/`）
  - `services/workQueueService.ts`：状态类型收敛 + `WorkItem.resolution` + `continue()` 方法。
  - `pages/WorkQueue.tsx`：状态标签收敛；按状态渲染动作（`awaiting-review` 提供「验收通过 / 驳回 / 继续」）；`done` 显示 resolution 徽标。
- **rock 端**（`workspace/rock/packages/rock/rock-tasks/src/`）
  - `client/TasksSection.tsx`：状态顺序/终态集/可执行集收敛，状态标签与 tone/dot 收敛。
  - `client/locales.ts`：更新 `status.*` 文案（en/zh），移除 accepted/rejected、补充 resolution 相关文案。

### REQ-2 — 事件→任务关联 + seagull 任务详情展示事件

- **后端**
  - `schemas/connector-session.schema.ts`：新增 `taskId?: string`（indexed）。
  - `schemas/connector-event.schema.ts`：新增 `taskId?: string`（indexed）。
  - `modules/connectors/connector-session.service.ts`：`registerSession(agentId, sessionId, taskId?)` 落 taskId。
  - `modules/connectors/gateway/connector-gateway.{controller,service}.ts`：`registerSession` 透传 taskId。
  - `modules/connectors/connector-event.service.ts`：`ingest` 时把 `session.taskId` 戳到事件上。
  - `modules/work-queue/`：新增 `GET /work-queue/:id/events`（按 taskId 查询 connector 事件，时间升序）。
- **rock 端**：`rock-tasks/src/index.ts` 的 `registerSession` 带上 `taskId`。
- **seagull 前端**：`WorkQueue.tsx` 新增任务详情视图（任务信息 + 历史时间线 + agent 工具回传事件列表 + 按状态动作按钮）；`workQueueService.ts` 新增 `listEvents(id)`。

### REQ-3 — rock 端记录 agent tool 工作记录

- **rock 端**（`workspace/rock/packages/rock/`）
  - 新增本地工作记录：`rock-tasks` 记录 `taskId ↔ sessionId` 映射；`gateway-reporter`（或独立小服务）持久化 tool 工作记录（`tool.call/tool.result` 等，按 session/task 索引，不被上报 flush 清空）。
  - `rock-tasks/src/client/` 新增任务详情面板，展示本地 agent tool 工作记录。

## 4. 影响范围

| 层级 | 改动 | 类型 |
|------|------|------|
| 后端（seagull） | work-queue（状态机 + continue + resolution + events 端点） | 破坏性状态变更 |
| 后端（seagull） | connectors（session/event 加 taskId + 透传 + 事件戳 taskId） | 字段扩展 |
| 前端（seagull） | WorkQueue 页面 + 详情视图 + service | 交互 + 新增视图 |
| rock | rock-tasks（状态 + 详情面板 + taskId 透传） | 交互 + 新增 |
| rock | gateway-reporter（工作记录持久化） | 新增 |
| DB | `work_items` / `connector_sessions` / `connector_events` 字段扩展 | 无破坏性迁移 |

## 5. 风险

- 状态枚举收敛为**破坏性变更**：前后端 + rock + 测试（`work-queue.service.spec.ts`、`rock-tasks.spec.ts`）需同步。
- 存量 `accepted/rejected` 数据需展示层兼容（映射为 `done` + 推断 resolution）。
- rock 端 UI 需遵守 `docs/rules/UI.md`、locale-owned copy、客户端原语规范。

## 6. Requirement 拆解

| ID | 描述 | 状态 |
|----|------|------|
| REQ-0057 | 状态收敛 + 按状态交互（seagull + rock） | draft |
| REQ-0058 | 事件→任务关联 + seagull 任务详情展示回传事件 | draft |
| REQ-0059 | rock 端本地持久化 + 展示 agent tool 工作记录 | draft |
