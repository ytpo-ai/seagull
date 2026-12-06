# Requirement: REQ-0061

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0061 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_P0_PLAN](../plan/TASK_MANAGEMENT_P0_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | done |
| 创建日期 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

`WorkQueueService.create()` 对 `requirement` 与 `task` 共用一套逻辑：只要传了执行者就置 `in-progress`。但需求的合法状态是 `pending → planning → planned → done`，没有 `in-progress`，导致「新建需求 + 分配 Bot」后需求进入非法状态 `in-progress`，后续 `plan()` 因迁移表不含 `in-progress` 而抛冲突，需求卡死。

### 2.2 目标

1. `create()` 增加类型守卫：`type === 'requirement'` 时忽略（或拒绝）`executorId`，初始状态恒为 `pending`，history action 为 `created`。
2. seagull 前端新建向导：`type === 'requirement'` 时隐藏「任务分配」步骤（Step2），直接创建。

## 3. 验收条件

- [ ] 后端：需求创建即使传 `executorId` 也落 `pending`（或被拒绝），不进入 `in-progress`
- [ ] 后端：任务创建传 `executorId` 仍进入 `in-progress`（保持现状）
- [ ] 前端：选择「需求」时无「任务分配」步骤（或该步骤明确禁用/隐藏）
- [ ] `work-queue.service.spec.ts` 新增需求+executorId 的用例并通过

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../work-queue/work-queue.service.ts` | `create()` 按 type 区分初始状态 / 是否允许 executorId |
| `app/backend/.../work-queue/work-queue.service.spec.ts` | 新增用例 |
| `app/frontend/src/pages/WorkQueue.tsx` | 需求类型隐藏 Step2 |

## 5. Fix 记录

（暂无）
