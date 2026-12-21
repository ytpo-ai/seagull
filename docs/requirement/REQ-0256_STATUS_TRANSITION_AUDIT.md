# Requirement: REQ-0256_STATUS_TRANSITION_AUDIT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0256 |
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

`history` 缺触发源/触发人结构化字段；`bot-completed` 由 `run.complete` 自动流转，经常出现 bot 仍在执行、状态已误判为完成。

### 2.2 目标

1. 每次状态切换落「触发源(source) + 触发人/bot ID(actorType+actorId) + 时间(at) + 备注(note)」四要素。
2. `bot-completed` 改为只认执行 bot 调用 MCP 自报（备注=任务完结证明），移除 `run.complete` 自动流转。

### 2.3 验收条件

- [ ] history 每条含 `source`/`actorType`/`actorId`/`at`/`note`（note 可空）。
- [ ] 人接口触发记 `human-api` + 触发人 ID；bot MCP 触发记 `bot-mcp` + bot ID；系统自动记 `system`。
- [ ] `run.complete` 事件不再自动把任务置为 `bot-completed`。
- [ ] 执行 bot 经 `task.update(status=bot-completed, note=...)` 自报，无 note 报错。

## 3. 技术方案摘要

见 [PLAN-0304 §5.2](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md)。核心：`WorkItemHistoryEntry` 扩展审计字段；`connector-event.service.ts` 删除自动流转；`task-tool-handler` 接线 `note` 并强制 bot-completed 必填。

### 影响范围

- **后端**：`work-item.schema`、`work-queue.service`、`connector-event.service`、`task-tool-handler`、`builtin-tool-catalog`。
- **配置**：执行 bot 工具授权（`builtin.work.task.update`）。
- **技能**：`rock-task-receipt`、`bot-{no}` 身份 skill 文案。
- **API**：`task.update` 增 `note` 字段。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0256_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 移除自动流转后，旧 bot 未升级 skill 会滞留 `in-progress`，需同步 skill 指引。
- `source`/`actorType` 枚举见 PLAN-0304 §9。
