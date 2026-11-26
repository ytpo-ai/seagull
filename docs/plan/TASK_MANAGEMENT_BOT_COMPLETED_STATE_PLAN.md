# Plan: 任务管理增加「bot 执行完成」状态（bot-completed）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0240 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | — |
| 创建日期 | 2026-11-20 |

> 类型：plan
> 状态：✅ 已确认（2026-11-20）
> 日期：2026-11-20

## 1. 背景

当前工作队列状态机为 6 态：`pending → in-progress → awaiting-review → done`（+ `blocked` 旁路 / `cancelled` 软删除）。

存在语义缺口：外部 agent（Rock bot）执行任务时，`run` 后进入 `in-progress`；bot 执行完毕会上报 `run.complete` 事件，但该事件**只**写 `run.completed` 动作日志、收尾 connector session（`ConnectorEventService.routeEvent`），**不流转 work item 状态**。因此 bot 跑完后任务仍停在 `in-progress`，直到人工显式 `submit` 才进入 `awaiting-review`。「bot 已跑完」与「bot 正在执行」被混在同一个 `in-progress` 状态里。

## 2. 目标

在 `in-progress` 与 `awaiting-review` 之间新增 `bot-completed` 状态，语义为「bot 执行完成，待人工处理/提交」：

```
pending → in-progress → bot-completed → awaiting-review → done
```

| 状态 | 语义 |
|---|---|
| `pending` | 已创建，未执行 |
| `in-progress` | 已交给 bot，bot 执行中 |
| `bot-completed`（新增） | bot 执行完成，待人工处理/提交 |
| `awaiting-review` | 已提交审核 |
| `done` | 终态（`resolution: accepted/rejected`） |
| `blocked` / `cancelled` | 不变 |

## 3. 执行步骤

### Step 1：后端 Schema + 契约
- `app/backend/apps/agents/src/schemas/work-item.schema.ts`：`WorkItemStatus` 枚举与 `@Prop enum` 增加 `bot-completed`；`WorkItemAction` 增加 `bot-completed`。
- `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts`：`WORK_ITEM_TRANSITIONS` 更新（`in-progress → bot-completed`；`bot-completed → awaiting-review/in-progress/blocked/cancelled`；`in-progress` 移除 `awaiting-review` 以强制「先 bot 完成再提交」）。

### Step 2：后端 Service
- `work-queue.service.ts`：
  - 新增 `markBotCompleted(id, by)`：`in-progress → bot-completed`，幂等（非 `in-progress` 不流转、非 task 拒绝）。
  - `submit()`：源状态由 `in-progress` 改为 `bot-completed`（严格）。
  - `run()`：`runnable` 增加 `bot-completed`（允许重新执行）。
  - `listForEmployee()`：默认状态列表纳入 `bot-completed`。

### Step 3：后端自动触发
- `connector-event.service.ts`：注入 `WorkQueueService`；`routeEvent` 增加 `taskId` 入参；`run.complete` 且 `scenario === 'task-execution'` 且存在 `taskId` 时调用 `markBotCompleted(taskId, agentId)`。

### Step 4：前端
- `app/frontend/src/services/workQueueService.ts`：`WorkItemStatus` 增加 `bot-completed`。
- `app/frontend/src/pages/WorkQueue.tsx`：`STATUS_LABELS` / `statusVariant` / 筛选（自动从 `STATUS_LABELS` 派生）/「提交验收」动作条件由 `in-progress` 改为 `bot-completed` / 阻塞入口纳入 `bot-completed`。

### Step 5：测试
- 更新 `work-queue.service.spec.ts`（submit 源状态 + 新增 markBotCompleted 用例）、`connector-gateway.service.spec.ts` 描述对齐。

### Step 6：文档
- `docs/product/ENUMS_AND_STATES.md` §12：状态收敛为 7 态，记录 `bot-completed`。
- `docs/feature/WORK_QUEUE.md` §1.3：状态机更新。
- `docs/technical/WORK_QUEUE.MD` §3/§4：同步（或标注已由 ENUMS §12 收敛）。

## 4. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0099 | 任务管理新增 bot-completed 状态（run.complete 自动流转） | [链接](../requirement/REQ-0099_BOT_COMPLETED_STATE.md) | in-progress |

## 5. 关键影响点

- **后端 Schema / 契约 / Service**：work_item 状态机扩展。
- **后端 ConnectorEvent**：`run.complete` 事件自动流转（仅 task-execution 场景）。
- **前端**：WorkQueue.tsx 状态展示/筛选/动作。
- **文档**：ENUMS §12 + feature + technical。

## 6. 风险与依赖

- **事件幂等 / 竞态**：`run.complete` 重复上报需幂等；`markBotCompleted` 用条件更新 + 非 `in-progress` 直接返回，防止重复/回退。
- **存量数据**：已处于 `in-progress` 且 bot 已完成的存量条目不会自动补状态，需人工 `submit` 或重新触发；不在本次迁移范围内。
- **范围**：仅覆盖 Rock 外部连接器路径（work item 状态机）；内部 agent 执行走独立 `agent task` 状态（`queued/running/succeeded/...`），不在本次改动内。

## 7. 验收标准

- [ ] 后端 `WorkItemStatus` 含 `bot-completed`，迁移表 `in-progress → bot-completed → awaiting-review` 合法。
- [ ] `submit` 仅允许 `bot-completed → awaiting-review`，从 `in-progress` 直接提交被拒。
- [ ] `run.complete`（task-execution + taskId）自动将 `in-progress` 任务流转为 `bot-completed`，重复上报不重复流转。
- [ ] 前端正确展示 `bot-completed` 标签/配色/筛选，并可从中「提交验收」。
- [ ] 相关单测通过，lint/typecheck 通过。
