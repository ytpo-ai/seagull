# Requirement: REQ-0276_ROCK_WORKFLOW_CONFIG_DRAWER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0276 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_WORKFLOW_CONFIG_DRAWER_PLAN](../plan/ROCK_WORKFLOW_CONFIG_DRAWER_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-ccbf93dd-0e52-4fdd-8b81-e42f4c649b6c |
| 状态 | draft |
| 创建日期 | 2026-12-27 |
| 最后更新 | 2026-12-27 |

## 2. 需求描述

### 2.1 背景

专属助理的「MCP 部署开关」「自动派发任务开关」目前放在 Rock Bot 详情抽屉（`rock-bot-manager` 的 `BotDetailDrawer`「专属助理」区块），但功能上属于工作流程配置，应放到「工作」看板。派发相关的重派上限、每轮派发数、每 bot 并发上限、轮询间隔目前缺失或只可 `cordis.yml` 配置，需统一为可界面配置。

### 2.2 目标

把「工作流程配置」从 Bot 详情抽屉迁移到「工作」看板：工具栏提供「配置」按钮，打开抽屉管理 6 项配置，配置持久化并运行时生效。

### 2.3 验收条件

- [ ] `BotDetailDrawer` 不再出现「MCP 部署」「自动派发」两个开关。
- [ ] 「工作」看板工具栏出现「配置」按钮，点击打开配置抽屉。
- [ ] 抽屉含 6 项：MCP 部署开关、是否自动派发任务开关、可重复派发次数、每次最多派发任务数、每个 bot 最多可同时执行任务数、任务派发循环间隔时间。
- [ ] 自动派发开关在 MCP 部署关闭时禁用/受限；关闭 MCP 部署时联动关闭自动派发。
- [ ] 配置写入 `.rock/assistant.json`，Rock 重启后保留。
- [ ] 轮询间隔改动后即时生效（重建定时器）；每轮派发任务数不超过「每次最多派发任务数」；单任务重派达到「可重复派发次数」后不再自动派发并记录 `dispatch.skip( reason:'retry-limit' )`；派发 prompt 注入「每 bot 并发上限」并按其过滤候选 bot。
- [ ] `rock-tasks` 单测、`typecheck`、`verify-client-ui-i18n` 通过。

## 3. 技术方案摘要

- `rock-tasks` 新增 `WorkflowConfig` 状态（`mcpEnabled` / `autoAssignEnabled` / `repeatDispatchLimit` / `maxDispatchPerRound` / `maxConcurrentPerBot` / `dispatchIntervalMs`），持久化到 `.rock/assistant.json`；`mcpEnabled` 读写委托 `rockLlmAdapter`。
- Remote 收敛为 `getWorkflowConfig()` / `setWorkflowConfig(patch)`。
- 编排轮询器参数可配：间隔动态重启、每轮派发封顶、重派上限过滤、并发上限注入派发 prompt。
- 客户端在 `TasksSection` 工具栏加「配置」按钮，新增 `WorkflowConfigDrawer` 组件。
- `rock-bot-manager` 移除详情抽屉的助理控制区块及相关 Remote/类型。

### 影响范围

- **前端**：`rock-tasks` 客户端（工具栏 + 抽屉 + i18n）；`rock-bot-manager` 客户端（删区块）。
- **后端/运行时**：`rock-tasks`（状态 + 持久化 + 编排轮询 + prompt）。
- **数据库**：无（本地 JSON 文件）。
- **API**：`rock-tasks` Remote 增 `getWorkflowConfig`/`setWorkflowConfig`、删 `getAutoAssignEnabled`/`setAutoAssignEnabled`；`rock-bot-manager` Remote 删 3 个助理控制方法。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0276_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 配置作用域为员工级全局。
- 「每 bot 并发上限」仅 Rock 派发侧生效，云端「会话≤3」硬约束保留兜底。
- 「可重复派发次数」达到上限后仅停止自动派发并记录日志、任务留 `pending` 转人工；「标记阻塞」需云端 block 通道，不在本需求范围。
- 派发 skill `rock-task-dispatch.md` 写死「会话≤3」通过 prompt 注入覆盖，skill 文案对齐作为后续项。
