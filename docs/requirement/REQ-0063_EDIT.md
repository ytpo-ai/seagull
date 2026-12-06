# Requirement: REQ-0063

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0063 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_EDIT_DELETE_PLAN](../plan/TASK_MANAGEMENT_EDIT_DELETE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | done |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

任务队列条目创建后无法修改，标题/描述/项目/负责人写错只能删除重建（当前也删不了）。需补编辑能力。

### 2.2 目标

1. 后端新增 `update()` + `PATCH /work-queue/:id`，可改 `title`（必填）、`description`、`projectId`、`assignee`。
2. 全部状态可编辑，不改变 `status` / `executorId`。
3. 前端列表行新增「编辑」入口，编辑弹窗承载标题/描述/项目/负责人，保存后刷新。

## 3. 验收条件

- [ ] PATCH 更新标题/描述/项目/负责人生效
- [ ] 空标题被拒
- [ ] 前端编辑弹窗复用项目/负责人下拉，保存后列表刷新

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../work-queue/contracts/work-item.types.ts` | 新增 `UpdateWorkItemInput` |
| `app/backend/.../work-queue/work-queue.service.ts` | 新增 `update()` |
| `app/backend/.../work-queue/work-queue.controller.ts` | 新增 `PATCH /:id` |
| `app/frontend/src/services/workQueueService.ts` | 新增 `update()` |
| `app/frontend/src/pages/WorkQueue.tsx` | 编辑弹窗 + 行内「编辑」按钮 |

## 5. Fix 记录

（暂无）
