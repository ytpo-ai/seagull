# Requirement: REQ-0066

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0066 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_STATE_FLOW_PLAN](../plan/TASK_MANAGEMENT_STATE_FLOW_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

状态机与真相源 `ENUMS_AND_STATES.md` §12 漂移；创建选 Bot 即 `in-progress` 但无下发（「假象」）。

### 2.2 目标

1. 状态机对齐（D1：保留需求 `planning/planned` + `blocked` 旁路，`continue` 为动作）。
2. `create()` 指定 Bot → `pending`（预分配），非 `in-progress`。
3. 修订 `ENUMS_AND_STATES.md` §12 消除漂移。

## 3. 验收条件

- [ ] 任务创建选 Bot 后 `pending`（预分配），非 `in-progress`
- [ ] 需求创建恒 `pending`
- [ ] 迁移表与 ENUMS §12 一致

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../schemas/work-item.schema.ts` | 状态枚举/注释对齐 |
| `app/backend/.../work-queue/contracts/work-item.types.ts` | 迁移表 |
| `app/backend/.../work-queue/work-queue.service.ts` | `create()` 预分配 pending |
| `docs/product/ENUMS_AND_STATES.md` | §12 修订 |

## 5. Fix 记录

（暂无）
