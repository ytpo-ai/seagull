# Requirement: REQ-0260_Rock 专属助理自动派发

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0260 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) · [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-a624c962-1bff-4752-8ff0-5081c0dff521 |
| 状态 | done |
| 创建日期 | 2026-12-24 |
| 最后更新 | 2026-12-24 |

## 2. 需求描述

### 2.1 背景

工作队列里的待执行（`pending`）任务目前需人工在 Rock 看板逐个「执行」指派 bot，缺少自动编排。由专属助理承担自动派发：每个 Rock 定时轮询自己可见的 pending 任务，有则拉起专属助理会话，按「任务内容 + bot 能力」把任务指派到合适 bot 并自动拉起执行会话。

### 2.2 目标

- Rock 定时（默认 60s，可配）扫描可见 pending 任务；有则拉起专属助理会话编排。
- 专属助理按规则 A/B/C 选定 bot，用 `task.update(mode=assign, executorId=...)` 指派（pending → in-progress）。
- 指派成功后 Rock 自动拉起该 bot 的执行会话（thin-relay）；每 bot 同时最多 3 个活跃会话。
- 同一 `groupSlug` 的多个任务串行：仅当同 group 无 `in-progress` 任务时才派发下一个（开发任务建 task 时把 `planNo` 填入 `groupSlug`）。

### 2.3 验收条件

- [x] 任务池 / 指定负责人的 pending 任务，Rock 轮询后自动拉起专属助理会话并完成指派（无需人工点「执行」）。
- [x] 规则 A：`executorId` 已填的任务只派发给已认领且 active 的 bot；非认领 bot 被拒绝。
- [x] 规则 B：指定负责人、未指定 bot 的任务按能力匹配派发到已认领 bot。
- [x] 规则 C：项目任务优先项目专属 bot，其次全局 bot；跨项目 bot 不入选。
- [x] 会话≤3：某 bot 已有 3 个活跃任务会话时不再向其派发。
- [x] group 串行：同 `groupSlug` 仅 1 个任务 `in-progress`，其余在前序完成后逐个派发。
- [x] 指派后 Rock 自动拉起执行会话（`in-progress` 无活跃会话 → `launchSession`）。

## 3. 技术方案摘要

**Rock 侧（核心）**：扩展 `rock-tasks` 插件，新增编排轮询器与 `launchOrchestration()`（复用 `assistant` preset + 既有 `launchAssistant` 模式，会话 id 前缀 `assistant-orchestration-`，单飞）；新增编排 prompt 构造（拼入待执行任务 + 候选 bot 清单）；执行会话自动拉起复用 `launchSession`。

**云端侧（支撑）**：
- `roles.json` 给专属助理补 `builtin.agent.bot.list`。
- `agent.bot.list` 返回 `claimed`（seat_claims）+ `activeSessions`（connector_session 活跃任务会话数）+ 既有 `capabilities`/`projectId`。
- `task.update` 增加 `mode`（`edit`/`assign`/`transition`/`reprocess`）+ `executorId` 参数。
- `work-queue.service` 的 `assign`/`run` 增硬约束校验（已认领 + 项目归属 + 会话≤3 + group 串行）。

**编排 skill（新增 `rock-task-orchestration`）**：承载规则 A/B/C、会话≤3、group 串行的执行指令。

### 影响范围

- **Rock**：`rock-tasks`（轮询器 + 自动拉起 + 编排 prompt）。
- **云端**：`tools/builtin`（task-tool-handler + agent-tool-handler + catalog/definitions）、`work-queue`、`roles.json`。
- **Seed**：新增 `rock-task-orchestration` skill。
- **数据库**：无 schema 变更。
- **API/工具**：`agent.bot.list` 增字段；`task.update` 增 `mode`/`executorId`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0260_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-12-25 | agent_bots 缺独立 id 导致自动派发 `assertAssignable` 永远查不到 bot（`_id → id` 全量切换） | [fix](../fix/2026-12-25-agent-bot-id-backfill.md) |
| 2026-12-25 | 自动拉起会话无限重派发（fire-and-forget 委托 + `turn/end` 去重失效，会话持续累积） | [fix](../fix/2026-12-25-rock-tasks-session-re-launch-loop.md) |

## 5. 备注

- 会话≤3 以云端 `connector_session`（Rock `registerSession` 注册）为权威计数；派发前校验，极小竞态可接受。
- 自动拉起只覆盖「编排范围内」任务，不改人类手动「执行」流程。
- 能力匹配由专属助理 LLM 语义判断；硬约束后端强制校验兜底。
