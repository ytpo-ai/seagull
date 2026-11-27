# Requirement: REQ-0155_SEAGULL_DASHBOARD_OVERVIEW

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0155 |
| 所属 Feature | [USAGE_BILLING](../feature/USAGE_BILLING.md)（token）· [WORK_QUEUE](../feature/WORK_QUEUE.md) / [CONNECTOR](../feature/CONNECTOR.md)（执行任务） |
| 所属 Plan | [SEAGULL_DASHBOARD_OVERVIEW_PLAN](../plan/SEAGULL_DASHBOARD_OVERVIEW_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-7f5dbfef-d9ab-4656-94a6-9e5a6486b792 |
| 状态 | in-progress |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

Seagull 仪表盘仅展示「Agent 总数 / 活跃 Agent」，缺乏运营所需的关键指标：bot / 项目 / 执行中任务数，以及今日 / 本周 / 本月「执行任务数 + token 消耗」与分 bot 排行。

### 2.2 目标

1. 顶部展示 Bot 数 / 项目数 / 当前执行中任务数。
2. 展示今日 / 本周 / 本月总「执行任务数 + token 消耗」。
3. 分 bot 展示今日 / 本周 / 本月执行任务数 + token 消耗，按从高到低排序。

### 2.3 验收条件

- [ ] `/api/dashboard/overview` 返回 `counts.runningTasks`、`totals{today/week/month:{tasks,tokens}}`、`byBot[]`（按本月任务数降序）。
- [ ] 仪表盘顶部 3 个统计卡正确展示 Bot 数 / 项目数 / 执行中任务数。
- [ ] 今日/本周/本月总览与分 bot 表格数据与数据库聚合口径一致。
- [ ] 分 bot 表格支持按各列（任务数 / token）排序，默认按本月任务数降序。
- [ ] dashboard service 单测通过；`nest build agents`、前端 `tsc && vite build`、lint 通过。

## 3. 技术方案摘要

### 数据口径（已与用户确认）

- **Bot 数** = `agents` 中 `isActive=true` 数量（前端复用 `agentService.getAgents()`）。
- **项目数** = `projects` 中 `isActive=true` 数量（前端复用 `projectService.getProjects()`）。
- **当前执行中任务数** = `work_items`(status=in-progress) + `connector_sessions`(status=active)。
- **执行任务数** = `connector_sessions` 记录数（主口径，按 `createdAt` 分桶、按 `agentId` 归 bot）+ `work_items` 兜底（type=task、executorId 非空、status ∈ {in-progress, bot-completed, awaiting-review, done} 且 `id` 不在任何 connector_session.taskId 中，按 `updatedAt` 分桶、按 `executorId` 归 bot）。
- **token 消耗** = `llm_logs` 聚合 `tokens.total`（`$ifNull` 0），按 `timestamp` 分桶、按 `agentBotId`（回退 `agentId`）归 bot，bot 名优先取 `botName`，回退 join `agents`。
- **时间桶边界**（Asia/Shanghai，UTC+8）：今日=今日 00:00；本周=本周一 00:00；本月=本月 1 日 00:00。

### 影响范围

- **后端**：新增 `apps/agents/src/modules/dashboard/`（`dashboard.module.ts` / `dashboard.controller.ts` / `dashboard.service.ts` / `dashboard.service.spec.ts`），`AgentsAppModule` 注册；网关 `resolveTarget` 增加 `/api/dashboard`。
- **前端**：重写 `app/frontend/src/pages/Dashboard.tsx`；新增 `app/frontend/src/services/dashboardService.ts`。
- **数据库**：无变更。
- **API**：新增 `GET /api/dashboard/overview`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0155_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 排序：`byBot` 默认按「本月执行任务数」降序，其次按「本月 token 消耗」降序。
- 「执行中任务数」暂不做心跳超时判活（stuck active/running 脏数据后续单独处理）。
