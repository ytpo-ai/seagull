# Requirement: CONNECTOR_REQ-014_TASK_CARD_EXECUTE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-014 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_TASK_CARD_EXECUTE_PLAN](../plan/ROCK_TASK_CARD_EXECUTE_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-16 |
| 最后更新 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

REQ-008 落地了 Rock 概览 + 任务管理面板（只读平铺表格）。当前任务管理页无法按状态查看、无法看历史终态任务，也无法从页面触发执行。员工需要在任务卡片上直接「选/换执行 bot 并运行」，把任务分配给 bot，由 bot 绑定的外部 agent 工具执行，并让执行事件回流 Seagull。

### 2.2 目标

1. 任务管理页卡片化，按状态分组展示，支持状态筛选。
2. 可查看历史任务（终态 `accepted/rejected/done`，默认收起）。
3. 任务卡片有「执行」按钮；弹框内可选执行 bot；已分配 bot 的任务可在弹框内更换；无 bot 时禁用运行。
4. 「执行」= 后端分配 owner=bot + `in-progress`（第一版仅分配；thin-relay 会话委派外部工具 + 事件回流为后续需求，见 §5 备注）。

### 2.3 验收条件

- [ ] 任务管理页以卡片展示，按状态分组，支持状态筛选。
- [ ] 可切换查看历史（终态）任务，默认收起。
- [ ] 任务卡片有「执行」按钮，点击弹框可列出可选 bot（认领 ∪ 专属助理 ∪ 本地）。
- [ ] 已分配 bot 的任务，弹框内显示当前 bot 并可更换。
- [ ] 无可用 bot 时执行按钮禁用并给出原因。
- [ ] 执行后任务 owner=所选 bot 且状态为 `in-progress`（可换 bot）。
- [ ] （后续，本需求范围外）执行触发 thin-relay 会话委派外部工具，事件经 gateway-reporter 上报 Seagull（认领校验通过）。
- [ ] 相关单测/组件测试通过；`tsc` 通过；Rock `build` 通过。

## 3. 技术方案摘要

- **后端**：`connector-gateway.service.pollTasks` 增加历史状态支持；新增 `POST /v1/connectors/gateway/tasks/:id/run`（`work-queue` 增加 execute 语义：owner=bot + `in-progress`，可覆盖原 owner）。
- **Rock host**：`rock-tasks` Remote 增 `listBots()`（复用 `rock-bot-manager.listBotsUnified()`）与 `runTask(taskId, botId)`（调 run 端点分配 bot）。
- **Rock host**：`gateway-reporter` 从 `rockOnboarding.getRecord()` 解析真实 `employeeId`/`connectorClientId`。
- **Rock client**：`TasksSection` 重写为卡片（`AnimatedRows`/卡片 + `Tag`/`StateDot` + `SegmentedControl`/`Pill` + `Modal` + `Menu`）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/`（gateway）、`work-queue`。
- **前端**：Rock `packages/rock/rock-tasks`（host + client）、`packages/rock/gateway-reporter`、复用 `rock-bot-manager`。
- **数据库**：无新集合；`work_items` 复用。
- **API**：新增 `POST /v1/connectors/gateway/tasks/:id/run`；`GET /v1/connectors/gateway/tasks` 增加历史状态参数。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-014_DEVELOPMENT.md) | 进行中 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **事件回流链路已存在**：`gateway-reporter`（订阅 `session/event` → `POST /v1/connectors/report`）+ Seagull `ConnectorGateway.report()`（认领校验 + 入库）。
- **「执行=B（分配 + 启动 thin-relay 会话委派外部工具）」本需求回退为 A（仅分配）**：spike 已定位到可行路径，但需后续 requirement 落地——(1) 无 launcher 把 `seagull-identity.renderAgentLoopPatch()` 写回运行时 agent-loop；(2) 会话拉起已有参照实现（`packages/experimental/webhook/src/session.ts`）：`ctx.agentPresets.resolve('rock')` → `ctx.agentPresets.mount(agentCtx, 'rock')` 组合 thin-relay persona + tool-subagent，再 `ctx.agents.create({ sessionId })` + `handle.agent.followup(createUserMessage({ content: [{ type: 'text', text }], source }))`，但需解决 per-bot 工具绑定（rock preset 硬编码 codex）与 runtime 验证；(3) 事件回流需先经 `connector_sessions` 注册 session↔bot 映射。
- 本需求已修复 `gateway-reporter` 的 identity 解析（真实 employeeId/connectorClientId），为后续会话拉起铺路。
