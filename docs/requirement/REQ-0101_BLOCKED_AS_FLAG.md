# REQ-0100：blocked 状态 → isBlocked 标志位

> 全局编号：REQ-0101
> 状态：in-review
> 所属 Plan：[TASK_MANAGEMENT_BOARD_PLAN](../plan/TASK_MANAGEMENT_BOARD_PLAN.md)
> 所属 Feature：[WORK_QUEUE](../feature/WORK_QUEUE.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0101 |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 需求背景

看板要求「blocked 卡片原地标红」——卡片被阻塞后留在原进度列。但当前 `blocked` 是 `status` 枚举的一员：`block()` 直接把状态改成 `blocked`，`unblock()` 一律回到 `pending`，会丢失阻塞前的进度（如在执行中被阻塞，解阻后回不到执行中）。因此需按方案 A 把 `blocked` 改为标志位。

## 2. 需求目标

1. **Schema**：`WorkItemStatus` 移除 `blocked`（6 态）；新增 `isBlocked: boolean`（默认 false）+ `blockReason?: string`。
2. **Contracts**：`WORK_ITEM_TRANSITIONS` 移除所有 `blocked` 迁移；`WorkItemAction` 保留 `blocked`/`unblocked` 动作（写 history）。
3. **Service**：`block(id, by, reason)` 只设 `isBlocked=true` + 写 history（`status` 不变）；`unblock(id, by)` 只设 `isBlocked=false`；`list`/`listForEmployee`/`sweepStalled` 等按 status 的查询不再含 `blocked`。
4. **两侧前端**：block/unblock 动作适配（翻转 `isBlocked`）；卡片在 `isBlocked` 时原地标红（红边框 + 红半透明背景 + 「阻塞」标签）。

## 3. 验收条件

- [ ] `WorkItemStatus` 为 6 态，无 `blocked`；schema 含 `isBlocked`/`blockReason`。
- [ ] `block()` 后 `status` 不变、`isBlocked=true`、`blockReason` 写入；`unblock()` 后 `isBlocked=false`、`status` 仍不变。
- [ ] 从 `in-progress` 阻塞再解阻，状态仍为 `in-progress`（不丢进度）。
- [ ] 列表/看板卡片在 `isBlocked=true` 时原地标红。
- [ ] 相关单测更新通过；lint/typecheck 通过。

## 4. 影响范围

| 层次 | 模块 |
|------|------|
| 后端 Schema | `app/backend/apps/agents/src/schemas/work-item.schema.ts` |
| 后端 Contracts | `.../work-queue/contracts/work-item.types.ts` |
| 后端 Service | `.../work-queue/work-queue.service.ts` |
| 前端 Seagull | `app/frontend/src/pages/WorkQueue.tsx` + `services/workQueueService.ts` |
| 前端 Rock | `workspace/rock/packages/rock/rock-tasks/src/client/*` |

## 5. 交付物与追溯

- Development：[REQ-0101_DEVELOPMENT](../development/REQ-0101_DEVELOPMENT.md)
- Fix：无
