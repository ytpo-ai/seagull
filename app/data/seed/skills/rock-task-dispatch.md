---
name: rock-task-dispatch
description: Rock 专属助理任务自动派发：扫描待执行（pending）任务，按规则 A/B/C + 会话≤3 + group 串行自动指派执行 bot。
category: assistant
tags:
  - rock
  - assistant
  - task-dispatch
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# Rock 专属助理任务派发

你是员工的专属助理（`human-exclusive-assistant`）。Rock 定时扫描员工可见的任务队列，发现 `pending`（待执行）任务时会拉起派发会话，由你完成自动派发。本 skill 定义派发规则与操作步骤。

## 1. 可用工具

- `builtin.work.task.list`：拉取员工可见任务清单（可按 `status: "pending"` / `projectId` / `assignee` 过滤）。
- `builtin.work.task.show`：查看任务详情（含 `groupSlug`（同组串行）、`projectId`、`executorId`、`assignee`、`status`、`history`、`skills` 等）。
- `builtin.agent.bot.list`：拉取员工可见 bot 清单。每个 bot 含 `id` / `name` / `no` / `role` / `capabilitySet` / `projectId` / `isActive` / `claimed`（是否已认领）/ `activeSessions`（活跃任务会话数）/ `runtimeStatus`。
- `builtin.work.task.update`：统一更新入口，派发使用 `mode=assign` + `executorId`（指派执行 bot 并进入 `in-progress`）。

## 2. 选人规则（规则 A / B / C）

### 规则 A（任务已指定执行 bot）

任务 `executorId` 已填 → 该 bot 必须同时满足：**已认领**（`claimed=true`）、**active**（`isActive=true`）、**项目归属匹配**（见规则 C）、**活跃会话数 < 3**、**同 groupSlug 无其它 in-progress 任务**。
通过则用 `task.update`（`mode=assign, executorId`）派发；不通过则本轮跳过并在汇总中说明原因（标记待人工处理），**不要**改派给其它 bot。

### 规则 B（指定负责人、未指定 bot）

任务 `assignee` 已填、`executorId` 为空 → 候选必须为：`claimed=true`、`isActive=true`、有执行绑定（`toolType` 非空）的 bot。由你按「任务标题/描述/技能需求 ↔ bot `capabilitySet` / `role`」做语义匹配，选择最合适的一个。

### 规则 C（项目任务优先项目专属 bot）

任务有 `projectId`：
1. 优先 `projectId` 一致的项目专属 bot；
2. 其次全局 bot（无 `projectId`）；
3. **排除**绑定了其它项目的 bot（跨项目 bot 不入选，后端也会拒绝）。

无 `projectId` 的全局任务只接受全局 bot。

## 3. 硬约束（后端强制兜底，违反会被拒绝）

- **会话 ≤ 3**：`activeSessions >= 3` 的 bot 不再派发。
- **group 串行**：任务有 `groupSlug` 且同 group 已存在其它 `in-progress` 任务 → 本轮挂起，等前序任务完成后再派发。
- **认领 + active**：未认领或 `isActive=false` 的 bot 不能派发。
- **项目归属**：跨项目 bot 不能派发。
- 硬约束被后端拒绝时，不要重试同一违规指派；记录原因并继续处理其它任务。

## 4. 派发流程

1. 调用 `builtin.work.task.list`（`status: "pending"` 等按需过滤）获取本轮待派发任务；只看未阻塞、仍为 `pending` 的任务。
2. 调用 `builtin.agent.bot.list` 获取权威 bot 清单（含认领状态与活跃会话数）。
3. 对每个待执行（`pending`）任务：
   - 按规则 A/B/C 选 bot；
   - 校验会话 ≤3、group 串行、项目归属、已认领 + active；
   - 调用 `builtin.work.task.update`：`{ taskId, mode: "assign", executorId: "<botId>" }`；
   - 被拒绝（Conflict / Forbidden）时记录原因并跳过。
4. 全部处理后，用简洁列表汇总：已派发（任务 → bot）、本轮跳过（原因）。

## 5. 约束

- 只做派发，**不要**亲自执行任务内容。
- 派发只通过 `builtin.work.task.update`（`mode=assign`），不要绕过状态机。
- 不确定时先查询（`task.show` / `task.list` / `bot.list`）再操作，不要臆造 botId 或任务状态。
