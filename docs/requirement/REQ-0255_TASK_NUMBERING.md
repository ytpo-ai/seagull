# Requirement: REQ-0255_TASK_NUMBERING

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0255 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [TASK_MANAGEMENT_OPTIMIZATION_PLAN](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-183bb82d-a2df-40e8-adec-d83a256e5990 |
| 状态 | draft |
| 创建日期 | 2026-12-22 |
| 最后更新 | 2026-12-22 |

## 2. 需求描述

### 2.1 背景

任务 `id` 为 `randomUUID()`，无可读编号，人工沟通与检索不便。

### 2.2 目标

任务增加人类可读编号：`<项目slug>-<1位字母><4位数字>`（如 `seagull-A0001`），字母 A-Z 递增，电子表格式；只给 task，requirement 不编号。

### 2.3 验收条件

- [ ] 创建 task 时自动生成 `number`，格式 `<slug>-<字母><4位数字>`。
- [ ] 字母按 A→Z 递增，数字 0001→9999 进位（A9999 → B0001）。
- [ ] 项目内并发创建不撞号；不同项目编号互不干扰。
- [ ] 任务列表与详情前端可见编号。

## 3. 技术方案摘要

见 [PLAN-0304 §5.1](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md)。核心：`projects.taskSeq` 计数器 + 原子取号 + slug 拼接；编号算法 `letterIndex = floor((n-1)/9999)`。

### 影响范围

- **后端**：`shared/project.schema`、`work-queue`（service/schema）、`internal-api-client`、`task-tool-handler`。
- **前端**：`WorkQueue.tsx`、`workQueueService.ts`。
- **数据库**：`work_items.number`、`projects.taskSeq`。
- **API**：`task.create` 返回 `number`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0255_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 编号由服务端生成，`create` 入参不接受 `number`（防伪造）。
