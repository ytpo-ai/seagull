# Requirement: REQ-0156_ROCK_OVERVIEW_ENHANCE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0156 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient 概览面板） |
| 所属 Plan | [ROCK_CONSOLE_UI_REFACTOR_PLAN](../plan/ROCK_CONSOLE_UI_REFACTOR_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-7f5dbfef-d9ab-4656-94a6-9e5a6486b792 |
| 状态 | in-progress |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

Rock 概览面板（REQ-0031）目前仅按 bot 分栏展示「该 bot 的任务 + 是否运行中」，缺少运营视角的量化指标。参考 Seagull 仪表盘概览（REQ-0155），将 Rock 概览面板完善为对齐 Seagull 的指标形态：bot/项目/执行中任务数 + 今日/本周/本月「执行任务数 + token 消耗」+ 分 bot 排行榜。

### 2.2 目标

1. 顶部展示 Bot 数 / 项目数 / 当前执行中任务数（均按本员工认领视角）。
2. 展示今日 / 本周 / 本月总「执行任务数 + token 消耗」。
3. 分 bot 展示任务排行榜 + Token 排行榜，按所选周期（本月/本周/今日）从高到低排序，配横向柱图。

### 2.3 验收条件

- [ ] `rockTasks.overview()` Remote 返回 `counts{bots,projects,runningTasks}` + `totals{today/week/month:{tasks,tokens}}` + `byBot[]`（按本月任务数降序）。
- [ ] 概览面板渲染统计卡 + 周期总览 + 任务/Token 双排行榜（横向柱图 + 本月/本周/今日切换）。
- [ ] 执行任务数按 pollTasks（含 done 终态）聚合，token 按本地 adapter 请求日志聚合，时间桶对齐 Asia/Shanghai。
- [ ] rock-log-store / cloud-llm-adapter / rock-tasks 相关单测通过；`tsc -b`、host/client bundle、oxlint 通过。

## 3. 技术方案摘要

### 数据口径（Rock 本地，按本员工认领视角）

- **Bot 数** = `rockTasks.listBots()`（claimed ∪ assistant ∪ local）数量。
- **项目数** = `rockTasks.listProjects()` 数量。
- **当前执行中任务数** = `listTasks()` 中 `status='in-progress'` 的数量。
- **执行任务数** = `listTasks()` 中 `type='task'` 且 `executorId` 非空的任务，按 `createdAt` 分桶、按 `executorId` 归 bot（pollTasks 含 done 终态，故含历史）。
- **token 消耗** = 本地 `rockLlmAdapter`（cloud-llm-adapter）请求日志按 `timestamp` 分桶、按 `agentBotId` 归 bot；单条 token 取 `tokens.total ?? input + output`。
- **时间桶边界**：Asia/Shanghai（UTC+8），今日/本周一/本月 1 日 00:00。

### 实现位置（Rock 仓库 `workspace/rock`）

- `packages/rock/rock-log-store`：`RotatingJsonlLog` 新增公开 `all(key?)`（返回 newest-first 全量历史，复用现有 `history()` 缓存）。
- `packages/rock/cloud-llm-adapter`：`RockLlmAdapterService` 新增 `all()` 透出全量请求日志。
- `packages/rock/rock-tasks`（host）：`RockTasksController` 新增 `@Remote overview()`，聚合任务（`listTasks`）+ token（`ctx.get('rockLlmAdapter').all()`）+ counts；新增时间桶 helper；`types.ts` 增 `RockOverview` / `OverviewBotRow` 等类型。
- `packages/rock/rock-tasks`（client）：重写 `OverviewSection.tsx` 对齐 Seagull（统计卡 + 周期总览 + 任务/Token 双排行榜 + 横向柱图 + 周期切换）；`locales.ts` 增 overview 文案。
- 重新生成 typert remote-client 声明（`@rock/rock-tasks/remote`）。

### 影响范围

- **Rock 仓库**：`rock-log-store`、`cloud-llm-adapter`、`rock-tasks`（host remote + client 面板 + locales + types）。
- **Seagull 后端 / 数据库**：无改动（`pollTasks` 已含 done 终态；token 走 Rock 本地 adapter 日志）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0156_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 排序：`byBot` 默认按「本月执行任务数」降序，其次按「本月 token」降序。
- 适配器日志为本地有界日志（ring + 分片），「本月」窗口可能受磁盘保留量限制，超出部分记 0（与 Rock 本地存储定位一致，不做云端回填）。
