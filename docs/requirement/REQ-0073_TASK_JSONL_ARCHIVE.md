# Requirement: REQ-0073 每任务 JSONL 归档 + 任务回执 skill

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0073 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-review |
| 创建日期 | 2026-11-17 |
| 最后更新 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

现有任务记录是单文件 `.rock/task-work-records.jsonl`，只记 6 类事件，无法按任务回看、无原始需求快照、无任务回执。需要升级为「一任务一 JSONL 归档」。

### 2.2 目标

1. 每个任务执行创建 DSH 风格 JSONL 文件（header + 追加事件行），落在 `resolveTaskPath(taskId, projectId)`。
2. 文件记录：任务原始需求快照（`task.definition`）+ agent 执行数据（turn/step/tool/assistant + usage）+ 任务回执（`task.receipt`）。
3. 提供 `TaskArchiveStore` 扫描工作空间索引历史任务；`listWorkRecords(taskId)` 改为读单任务文件。
4. `launchSession` 注入 cwd = workspace root。
5. 新增 skill `rock-task-receipt`，执行 bot 按 skill 直接写回执；引擎兜底补写。

### 2.3 验收条件

- [ ] `runTask` 时按有无 projectId 创建对应任务 JSONL，写入 header + `task.definition`
- [ ] 会话事件（含 `assistant/message` + usage）追加到任务 JSONL
- [ ] 多次执行（rejected→continue）追加 `run.start`/`run.end` 分节
- [ ] `TaskArchiveStore` 扫描工作空间索引出所有历史任务（header/definition/receipt 摘要）
- [ ] `launchSession` 的任务会话 cwd = workspace root
- [ ] skill `rock-task-receipt` 注入执行 bot 会话；bot 直接写回执后文件含合法 `task.receipt` 行
- [ ] 无回执/回执非法时引擎兜底补写最小回执（usage 来自 session-stats）

## 3. 技术方案摘要

- 改造 `rock-tasks`：`TaskWorkRecordStore` → 单任务文件写入（复用 `resolveTaskPath`）+ `TaskArchiveStore`（扫描 + 内存索引 + replay）。
- 事件转写复用现有 `ctx.on('session/event')`，补 `assistant/message` 与 token usage。
- `launchSession` 通过 `agents.create` 的 SessionHeader.cwd 注入 workspace root（seam 见 `packages/session/working-directory`）。
- 新增 skill `rock-task-receipt`（`ctx.skills.register(...)`），thin-relay 启动会话时注入任务上下文（taskId/projectId/workspaceRoot/回执文件路径），bot 用自身 `bash`/`write` 直接追加回执行。
- 引擎兜底：会话结束 / 任务转 `awaiting-review` 时校验回执行，缺失/非法则自动补最小回执。

### 影响范围

- **rock**：`packages/rock/rock-tasks`（持久化 + 归档 + cwd + skill 注册）、新增 skill `rock-task-receipt`
- **后端**：无
- **数据库**：无
- **API**：无新增（复用现有 gateway 端点）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0073_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 旧 `.rock/task-work-records.jsonl` 废弃不删；新记录不再写入。
- 回执由 skill 定义契约（可演进），代码只做校验 + 兜底，避免格式漂移。
