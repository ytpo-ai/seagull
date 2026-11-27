# Plan: SEAGULL_DASHBOARD_OVERVIEW

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0271 |
| 所属 Feature | [USAGE_BILLING](../feature/USAGE_BILLING.md)（token 口径）· [WORK_QUEUE](../feature/WORK_QUEUE.md) / [CONNECTOR](../feature/CONNECTOR.md)（执行任务口径） |
| 需求管理 ID | — |
| 所属项目 | Seagull 主站（`app/backend` + `app/frontend`） |
| Agent Name | dsh |
| Agent Session | session-7f5dbfef-d9ab-4656-94a6-9e5a6486b792 |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-27 |

## 2. 背景

Seagull 仪表盘（`/`，`app/frontend/src/pages/Dashboard.tsx`）当前只有「Agent 总数 / 活跃 Agent」两个统计卡，缺少运营视角的关键指标：当前有多少 bot / 项目 / 执行中任务，以及今日/本周/本月的「执行任务数 + token 消耗」及其分 bot 排行。运营无法一眼看清团队负载与成本分布。

## 3. 目标

1. 顶部展示 3 个统计卡：Bot 数 / 项目数 / 当前执行中任务数。
2. 中部展示「今日 / 本周 / 本月」总览：执行任务数 + token 消耗。
3. 底部分 bot 表格：每个 bot 的「今日 / 本周 / 本月」执行任务数 + token 消耗，按从高到低排序。

## 4. 执行步骤

1. [ ] 后端（agents 服务）新增 `dashboard` 模块：`GET /api/dashboard/overview`，聚合 `counts.runningTasks` + `totals{today/week/month:{tasks,tokens}}` + `byBot[]`（按「本月任务数」降序）。
2. [ ] 网关 `gateway-proxy.service.ts` 的 `resolveTarget` 增加 `/api/dashboard` → agents 服务路由。
3. [ ] 前端新增 `dashboardService.ts`，并重写 `Dashboard.tsx`：3 统计卡 + 今日/本周/本月总览 + 分 bot 可排序表格（默认本月任务数降序）。
4. [ ] 补充 dashboard service 单测（时间桶边界 + 聚合口径），跑 `nest build agents` + 前端 `tsc && vite build` + lint。
5. [ ] 落盘开发总结（`docs/development/REQ-0155_DEVELOPMENT.md`，经用户确认）并更新 feature 追溯表。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0155 | Seagull 仪表盘概览：bot/项目/执行中任务数 + 今日/本周/本月执行任务数+token 消耗（分 bot 排行） | [链接](../requirement/REQ-0155_SEAGULL_DASHBOARD_OVERVIEW.md) | in-progress |

## 6. 关键影响点

- **后端**：新增 `apps/agents/src/modules/dashboard/`（module/controller/service/spec），`AgentsAppModule` 注册。
- **前端**：重写 `app/frontend/src/pages/Dashboard.tsx`，新增 `app/frontend/src/services/dashboardService.ts`。
- **数据库**：无变更（只读聚合）。
- **API**：新增 `GET /api/dashboard/overview`；网关路由新增 `/api/dashboard`。
- **文档**：本 plan + REQ-0155 + 开发总结 + feature 追溯表。

## 7. 风险与依赖

- **脏数据**：`connector_sessions` 存在「stuck active」、`agent_runs` 存在「stuck running」→「当前执行中任务数」按当前口径（work_items in-progress + connector_sessions active）统计，暂不做超时判活，后续可加心跳超时过滤。
- **时区**：今日/本周/本月边界按 Asia/Shanghai（UTC+8）计算，后端服务部署需同区或按此固定偏移，避免跨日边界偏差。
- **口径依赖**：执行任务数以 `connector_sessions` 为执行次数主口径、`work_items` 兜底去重，token 消耗以 `llm_logs` 为准（已与用户确认）。

## 8. 备注

- 数据口径（已确认）：
  - **执行任务数** = `connector_sessions`（每条 = Rock 一次执行会话）按 `createdAt` 分桶 + `work_items`（type=task、executorId 非空、status ∈ {in-progress, bot-completed, awaiting-review, done} 且无对应 connector_session 的兜底项）按 `updatedAt` 分桶。
  - **token 消耗** = `llm_logs.tokens.total` 按 `timestamp` 分桶、按 `agentBotId`（回退 `agentId`）归 bot。
  - **当前执行中任务数** = `work_items`(in-progress) + `connector_sessions`(active)。
