# 开发记录：REQ-0101（blocked 状态 → isBlocked 标志位）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0101_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

将工作队列的 `blocked` 从 `status` 枚举移出，改为 `isBlocked` 布尔标志 + `blockReason`（方案 A），使「阻塞」成为叠加在进度状态之上的标志：卡片原地标红、`status` 保留进度（阻塞/解阻不再丢失进度）。同步为 `list` 新增 `unassigned` 筛选（任务池查询），并让 connector gateway DTO 透传 `isBlocked`/`blockReason` 供 Rock 展示。

## 2. 代码改动点

### Seagull 后端

| 文件 | 改动 |
|---|---|
| `schemas/work-item.schema.ts` | `WorkItemStatus` 移除 `blocked`（收敛为 6 态）；新增 `isBlocked`（默认 false）+ `blockReason` |
| `modules/work-queue/contracts/work-item.types.ts` | `WORK_ITEM_TRANSITIONS` 移除所有 blocked 迁移；`ListWorkItemsFilter` 新增 `unassigned` |
| `modules/work-queue/work-queue.service.ts` | `block()/unblock()` 只翻转 `isBlocked`（`status` 不变，条件更新防竞态/幂等）；`run()`/`listForEmployee()` 移除 blocked；`sweepStalled()` 跳过阻塞任务；`list()` 支持 `unassigned` 筛选 |
| `modules/work-queue/work-queue.controller.ts` | `list` 增 `@Query('unassigned')` |
| `modules/connectors/gateway/connector-gateway.service.ts` | `toTaskDto()` 透传 `isBlocked`/`blockReason` |

### Seagull 前端

| 文件 | 改动 |
|---|---|
| `services/workQueueService.ts` | `WorkItemStatus` 移除 blocked；`WorkItem` 增 `isBlocked`/`blockReason`；`list` 增 `unassigned` |
| `pages/WorkQueue.tsx` | block/unblock 动作按 `isBlocked` gate；卡片 `isBlocked` 原地标红（红边框 + 红半透明背景 + 「阻塞」标签 + 阻塞原因） |
| `components/ui/Badge.tsx` | 新增 `violet`/`muted` 变体（awaiting-review / cancelled 状态色） |

## 3. 关键设计决策

1. **blocked 改为标志位**（方案 A）：`blocked` 从 `status` 移除，改为 `isBlocked` + `blockReason`；`block/unblock` 只翻转标志、不动 `status`。这是「卡片原地标红」的前置——阻塞不再丢失进度（此前 `unblock` 一律回 `pending`）。
2. **任务池筛选 `unassigned`**：`unassigned=true` = `type=task` 且 `assignee`/`executorId` 均空；`unassigned=false` 用 `$nor` 排除未分配（供「待处理」列使用，避免与任务池重复）。
3. **sweepStalled 跳过阻塞**：阻塞任务是人为停滞（等解阻），不应被停滞扫描自动重派，查询加 `isBlocked: { $ne: true }`。

## 4. 验证

- Seagull 后端 agents `jest`（work-queue / connector-event / gateway 3 个 spec，52 passed）+ `nest build agents` 通过。
- Seagull 前端 `tsc --noEmit` 通过。
- Rock `rock-tasks` typecheck + vitest 通过（依赖本需求的 gateway DTO 透传）。

## 5. 关联 Fix

- 后续「编辑后看板/列表不刷新」修复（见 REQ-0102 开发记录）。
