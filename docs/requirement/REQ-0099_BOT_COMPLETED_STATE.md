# REQ-0099：任务管理新增 bot-completed 状态（run.complete 自动流转）

> 全局编号：REQ-0099
> 状态：in-progress
> 所属 Plan：[TASK_MANAGEMENT_BOT_COMPLETED_STATE_PLAN](../plan/TASK_MANAGEMENT_BOT_COMPLETED_STATE_PLAN.md)
> 所属 Feature：[WORK_QUEUE](../feature/WORK_QUEUE.md)（工作队列 / 状态机）
## 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0099 |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 需求背景

工作队列状态机为 6 态：`pending → in-progress → awaiting-review → done`。外部 agent（Rock bot）执行任务 `run` 后进入 `in-progress`，但 bot 跑完（上报 `run.complete`）后，work item 状态**不流转**，仍停在 `in-progress`——「bot 执行中」与「bot 已跑完」被混为一个状态，直到人工显式 `submit`。

## 2. 需求目标

在 `in-progress` 与 `awaiting-review` 之间新增 `bot-completed` 状态：

```
pending → in-progress → bot-completed → awaiting-review → done
```

- `bot-completed`：bot 执行完成，待人工处理/提交。
- 触发：`run.complete`（`scenario==='task-execution'` 且存在 `taskId`）时后端自动将 `in-progress` 流转为 `bot-completed`。
- 提交：`submit` 仅允许 `bot-completed → awaiting-review`（严格）。

## 3. 验收条件

- [ ] 后端 `WorkItemStatus` 枚举与 `@Prop enum` 增加 `bot-completed`。
- [ ] `WORK_ITEM_TRANSITIONS`：`in-progress → bot-completed`、`bot-completed → awaiting-review/in-progress/blocked/cancelled` 合法；`in-progress` 不再直接到 `awaiting-review`。
- [ ] 后端新增 `markBotCompleted(id, by)`：`in-progress → bot-completed`，幂等（非 `in-progress` 不流转），非 task 拒绝。
- [ ] `submit()` 源状态改为 `bot-completed`，从 `in-progress` 直接提交抛 `Invalid transition`。
- [ ] `ConnectorEventService` 在 `run.complete` + `task-execution` + `taskId` 时调用 `markBotCompleted`，重复 `run.complete` 不重复流转。
- [ ] `run()` 允许从 `bot-completed` 重新执行；`listForEmployee()` 默认状态纳入 `bot-completed`。
- [ ] 前端 `WorkItemStatus` 类型增加 `bot-completed`；`WorkQueue.tsx` 标签/配色/筛选展示新状态；「提交验收」动作在 `bot-completed` 态出现。
- [ ] 单测覆盖 `markBotCompleted`（正常流转 / 幂等 / 非 task 拒绝）与 `submit` 严格语义；lint/typecheck 通过。

## 4. 技术约束

- 事件幂等：`markBotCompleted` 通过 `transition` 条件更新（`guard.status === item.status`）+ 非 `in-progress` 提前返回，保证重复 `run.complete` 不回退状态。
- 依赖方向：`ConnectorEventService → WorkQueueService` 单向注入，`WorkQueueService` 不反向依赖 `ConnectorEventService`，无循环依赖。
- 范围仅覆盖 Rock 外部连接器路径；内部 `agent task` 状态（`queued/running/succeeded/...`）不在本次改动内。

## 5. 影响范围

| 层次 | 模块 | 说明 |
|------|------|------|
| 后端 Schema | `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItemStatus` / `@Prop enum` / `WorkItemAction` 增加 `bot-completed` |
| 后端 Contracts | `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts` | `WORK_ITEM_TRANSITIONS` 更新 |
| 后端 Service | `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `markBotCompleted` / `submit` / `run` / `listForEmployee` |
| 后端 Event | `app/backend/apps/agents/src/modules/connectors/connector-event.service.ts` | `routeEvent` 注入 `taskId` + `run.complete` 自动流转 |
| 前端 Service | `app/frontend/src/services/workQueueService.ts` | `WorkItemStatus` 增加 `bot-completed` |
| 前端 Page | `app/frontend/src/pages/WorkQueue.tsx` | 标签 / 配色 / 筛选 / 动作条件 |

## 6. 交付物与追溯

- Development：[REQ-0099_DEVELOPMENT](../development/REQ-0099_DEVELOPMENT.md)
- Fix：无
