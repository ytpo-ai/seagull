# Requirement: REQ-0064

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0064 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_EDIT_DELETE_PLAN](../plan/TASK_MANAGEMENT_EDIT_DELETE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | done |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

任务队列条目无法删除。需补软删除（保留历史），避免物理删除破坏追溯链。

### 2.2 目标

1. `WorkItemStatus` 新增 `cancelled`（终态），`WorkItemAction` 新增 `cancelled`。
2. 状态迁移：非终态（pending/planning/planned/in-progress/awaiting-review/blocked）→ `cancelled`。
3. 后端新增 `cancel()` + `POST /work-queue/:id/cancel`。
4. 默认列表排除 `cancelled`；显式 `status=cancelled` 可查。
5. 前端删除走二次确认，状态筛选补「已取消」。

## 3. 验收条件

- [ ] cancel 后条目进入 `cancelled`，默认列表不可见，`status=cancelled` 可见
- [ ] `done`/`cancelled` 不可再 cancel（迁移表拦截）
- [ ] rock 工作台不再显示已取消任务（listForEmployee 默认状态集不含 cancelled）

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../schemas/work-item.schema.ts` | `WorkItemStatus`/`WorkItemAction` 加 cancelled + enum |
| `app/backend/.../work-queue/contracts/work-item.types.ts` | 迁移表加 cancelled 出边/终态 |
| `app/backend/.../work-queue/work-queue.service.ts` | `cancel()` + list 默认排除 cancelled |
| `app/backend/.../work-queue/work-queue.controller.ts` | `POST /:id/cancel` |
| `app/frontend/src/services/workQueueService.ts` | `cancel()` + cancelled 状态 |
| `app/frontend/src/pages/WorkQueue.tsx` | 删除二次确认 + 状态筛选「已取消」 |
| `docs/product/ENUMS_AND_STATES.md` | §12 补 cancelled |

## 5. Fix 记录

（暂无）
