# Requirement: REQ-0067

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0067 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_STATE_FLOW_PLAN](../plan/TASK_MANAGEMENT_STATE_FLOW_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

`reject` / `block` 无 reason；换 Bot（run）/ 交接（handoff）/ 阻塞（block）无 UI 入口；编辑不能改 `executorId`。

### 2.2 目标

1. `reject` / `block` 增 reason 字段，历史可读。
2. 前端补 run / handoff / block / unblock UI 入口。
3. 编辑支持改 `executorId`。

## 3. 验收条件

- [ ] 驳回/阻塞带 reason 且历史可读
- [ ] 前端可换 Bot / 交接 / 阻塞
- [ ] 编辑可改 `executorId`

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../schemas/work-item.schema.ts` | reason 字段 + history |
| `app/backend/.../work-queue/work-queue.service.ts` | `reject` / `block` 增 reason 参数 |
| `app/backend/.../work-queue/work-queue.controller.ts` | body 增 reason |
| `app/frontend/src/pages/WorkQueue.tsx` | 生命周期动作 UI + 编辑改 executorId |

## 5. Fix 记录

（暂无）
