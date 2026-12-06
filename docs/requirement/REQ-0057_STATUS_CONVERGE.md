# Requirement: REQ-0057

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0057 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_QUEUE_INTERACTION_EVENT_PLAN](../plan/TASK_QUEUE_INTERACTION_EVENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-progress |
| 创建日期 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

当前 `WorkItemStatus` 保留 `accepted/rejected` 两个独立终态，无「继续执行」动作，状态机与产品真相源 `docs/product/ENUMS_AND_STATES.md` §12 不一致。

### 2.2 目标

1. 收敛 task item 状态机：
   - `pending → in-progress → awaiting-review → done`
   - `awaiting-review` 经 `continue` 动作回到 `in-progress`
   - 移除 `accepted/rejected` 独立终态，统一为 `done`，新增 `resolution` 字段（`accepted | rejected`）
2. `blocked` 保留为旁路状态
3. `requirement` 保留 `planning/planned`；其 `done` 判定从「全部子任务 accepted」改为「全部子任务 done」
4. seagull 与 rock 两端按状态渲染交互动作

## 3. 验收条件

- [ ] 后端状态枚举收敛，`accept`/`reject` 迁 `done` 且写 `resolution`
- [ ] 新增 `continue` 动作（`awaiting-review → in-progress`）
- [ ] seagull 前端：`awaiting-review` 显示「验收通过 / 驳回 / 继续」，`done` 显示 resolution 徽标
- [ ] rock 前端：状态顺序/终态集/可执行集收敛，文案更新
- [ ] 单元测试更新并通过（`work-queue.service.spec.ts`、`rock-tasks.spec.ts`）

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../schemas/work-item.schema.ts` | 状态枚举收敛 + `resolution` 字段 |
| `app/backend/.../work-queue/contracts/work-item.types.ts` | 迁移表 + `continued` 动作 |
| `app/backend/.../work-queue/work-queue.service.ts` | accept/reject/continue + run 可执行集 + recomputeRequirementDone |
| `app/backend/.../work-queue/work-queue.controller.ts` | 新增 `POST :id/continue` |
| `app/frontend/src/services/workQueueService.ts` | 状态类型 + `resolution` + `continue()` |
| `app/frontend/src/pages/WorkQueue.tsx` | 状态标签 + 按状态动作 |
| `workspace/rock/.../rock-tasks/src/client/TasksSection.tsx` | 状态收敛 + 动作 |
| `workspace/rock/.../rock-tasks/src/client/locales.ts` | 文案收敛 |

## 5. Fix 记录

（暂无）
