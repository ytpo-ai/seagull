# Requirement: REQ-0070

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0070 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_ENHANCEMENT_PLAN](../plan/TASK_MANAGEMENT_ENHANCEMENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

需求→任务拆解闭环（父子模型）只做一半；任务字段偏薄（无优先级/截止/标签）；分配/验收/驳回/阻塞无消息联动。

### 2.2 目标

1. 需求详情拆子任务 + 看子任务进度。
2. 任务增 priority / dueAt / tags 字段。
3. 分配/验收/驳回/阻塞联动消息中心。

## 3. 验收条件

- [ ] 需求页可拆子任务并查看进度
- [ ] 任务含优先级/截止/标签
- [ ] 分配/验收/驳回/阻塞触发通知

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../schemas/work-item.schema.ts` | priority/dueAt/tags 字段 |
| `app/backend/.../work-queue/` | 拆解端点 + 通知触发 |
| `app/frontend/src/pages/WorkQueue.tsx` | 需求拆解 UI + 字段编辑 |
| message-center | 接入通知 |

## 5. Fix 记录

（暂无）
