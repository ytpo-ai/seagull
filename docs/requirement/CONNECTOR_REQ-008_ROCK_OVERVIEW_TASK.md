# Requirement: CONNECTOR_REQ-008_ROCK_OVERVIEW_TASK

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-008 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_CONSOLE_UI_REFACTOR_PLAN](../plan/ROCK_CONSOLE_UI_REFACTOR_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

REQ-006 落地了导航壳（默认暂落插件面板）。本需求补齐控制台的「任务视角」：默认落地改为 Rock 概览面板（展示哪个 bot 在执行哪个任务 + 任务状态），并新增任务管理面板（云端 `work_items` 队列）。

### 2.2 目标

1. **Rock 概览面板**（默认落地）：按 bot 分栏展示「该 bot 的任务（含状态）」+「该 bot 是否正在运行（本地活跃 session）」。
2. **任务管理面板**：展示云端 `work_items` 队列（认领 bot 的任务），含状态/类型/owner 等字段，支持刷新（先只读展示）。
3. 默认落地视图从插件面板切换为概览面板。

### 2.3 验收条件

- [ ] 应用启动默认落在 Rock 概览面板。
- [ ] 概览面板按 bot 展示其任务与状态，并标注正在运行的 bot。
- [ ] 任务管理面板展示云端任务队列（复用 `GET /v1/connectors/gateway/tasks?employeeId=`），可刷新。
- [ ] 概览采用软关联（不新增 taskId↔session 契约）。
- [ ] 相关单测/组件测试通过；`test:gui` 通过；`build` 通过。

## 3. 技术方案摘要

- **任务数据源**：新增 Rock host Remote，轮询 `GET <gateway>/v1/connectors/gateway/tasks?employeeId=`（Seagull `connectorGatewayService.pollTasks`，已就绪），映射为客户端 `TaskSummary[]`。
- **概览聚合**：host 侧聚合「任务（owner=bot）+ 本地 session 活跃态（`session-query`/`session-stats`，按 agent id 归 bot）」→ 输出 `OverviewRow[]`（botId / tasks / active / status）。
- **面板**：新增 `packages/rock/rock-overview`（概览）与 `packages/rock/rock-task-manager`（任务管理），各注册 `sidebar.panellist` + `main`；概览 `order` 置首位并作为默认落地 `selectPanel('overview')`。

### 影响范围

- **Rock 仓库**：新增 `rock-overview`、`rock-task-manager` 插件；`rock-app/cordis.patch.yml` 挂载并切默认落地。
- **Seagull 后端**：无（`pollTasks` 已就绪）。
- **数据库**：无。
- **API**：Rock 侧新增 Typert Remote（任务轮询 / 概览聚合）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-008_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|------|------|
| — | — | — |

## 5. 备注

- **设计点**：概览「bot↔任务↔session」采用**软关联**（按 bot 分栏并排展示任务与活跃态），不做精确下钻；若后续需要「点任务→看执行会话」需新增 taskId 溯源（另行立项）。
- **依赖**：REQ-006 导航壳、REQ-007 面板体系已落地。
