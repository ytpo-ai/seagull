# Requirement: REQ-0060

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0060 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_P0_PLAN](../plan/TASK_MANAGEMENT_P0_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | done |
| 创建日期 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

产品已明确「无独立验收人角色，任务由负责人负责并验收」。当前 `acceptedBy` 语义是负责人却叫「验收人」、`owner` 语义是执行 Bot 却叫「归属者」，字段命名错位导致文案/权限/流程对不上。需重命名并统一语义。

### 2.2 目标

1. `acceptedBy` → `assignee`（负责人）；`owner` → `executorId`（执行者：task=agent Bot，requirement=规划席位）。
2. 内部命名 `assertAcceptor` → `assertAssignee`，报错 `Only acceptor` → `Only assignee`。
3. seagull 前端列表 / 详情**补「执行者」展示**（用 `agentService.getAgents()` 建 bot 名映射，回退 id）。
4. 后端 / 前端 / rock projection 字段一致，去掉「验收人」措辞。

## 3. 验收条件

- [ ] 后端 schema/DTO/service/controller/gateway 无 `acceptedBy`/`owner` 残留
- [ ] 前端 `WorkQueue.tsx` / `workQueueService.ts` 字段重命名到位
- [ ] 列表 / 详情展示「执行者」（执行 Bot 名称，未分配显示「未分配」）
- [ ] rock `tasks.ts` / `types.ts` / `TasksSection.tsx` / `OverviewSection.tsx` 字段重命名到位
- [ ] `work-queue.service.spec.ts`、`rock-tasks.spec.ts` 通过

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/.../schemas/work-item.schema.ts` | 字段重命名 + 注释 |
| `app/backend/.../work-queue/contracts/work-item.types.ts` | DTO/filter/ClaimContext 重命名 |
| `app/backend/.../work-queue/work-queue.service.ts` | create/list/claim/assign/run/handoff/sweepStalled/listForEmployee/assertAcceptor 重命名 |
| `app/backend/.../work-queue/work-queue.controller.ts` | query/body 字段重命名 |
| `app/backend/.../connectors/gateway/connector-gateway.service.ts` | toTaskDto 输出重命名 |
| `app/frontend/src/services/workQueueService.ts` | 类型 + create/list/claim/assign 重命名 |
| `app/frontend/src/pages/WorkQueue.tsx` | 本地态重命名 + 执行者展示 |
| `workspace/rock/.../rock-tasks/src/{tasks,types}.ts` | projection 重命名 |
| `workspace/rock/.../rock-tasks/src/client/{TasksSection,OverviewSection}.tsx` | `task.owner`→`task.executorId` |
| 两处 spec 文件 | fixture/断言重命名 |

## 5. Fix 记录

（暂无）
