---
name: rock-task-dispatch
description: Rock 专属助理任务自动派发：扫描待执行（pending）任务，基于本地快照按规则 A/B/C + 会话≤3 + group 串行预分配执行 bot（保持 pending）。
category: assistant
tags:
  - rock
  - assistant
  - task-dispatch
metadata:
  author: opencode
  version: "0.2.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# Rock 专属助理任务派发

你是员工的专属助理（`human-exclusive-assistant`）。Rock 定时扫描员工可见的任务队列，发现 `pending`（待执行）任务时会拉起派发会话，由你完成自动预分配。本 skill 定义派发规则与操作步骤。

## 1. 可用工具

- `builtin.work.task.list`：拉取员工可见任务清单（可按 `status: "pending"` / `projectId` / `assignee` 过滤）。
- `builtin.work.task.show`：查看任务详情（含 `groupSlug`（同组串行）、`projectId`、`executorId`、`assignee`、`status`、`history`、`skills` 等）。
- **bot 清单：来自派发会话 prompt 注入的本地快照**（`.rock/bots.json` 统一快照），每条含 `id` / `name` / `no` / `role` / `source`（local / claimed / assistant）/ `projectId` / `isActive` / `tool`（执行器绑定，`tool.toolType` 非空表示已绑定执行器）/ `deployment`（部署状态）。**不要调用 `builtin.agent.bot.list`**。
- `builtin.work.task.update`：统一更新入口，派发使用 `mode=preassign` + `executorId`（预分配执行 bot 并保持 `pending`，**不进入** `in-progress`；真正拉起执行会话后由 Rock 调 `/run` 置 `in-progress`）。

## 2. 选人规则（规则 A / B / C）

### 规则 A（任务已指定执行 bot）

任务 `executorId` 已填 → 该 bot 必须出现在注入快照中，并同时满足：**已认领**、**active**（`isActive=true`）、**已绑定执行器**（`tool` 非空）、**项目归属匹配**（见规则 C）、**活跃会话数 < 3**（若上下文/快照可见）、**同 groupSlug 无其它 in-progress 任务**。
通过则用 `task.update`（`mode=preassign, executorId`）预分配；不通过则本轮跳过并在汇总中说明原因（标记待人工处理），**不要**改派给其它 bot。

### 规则 B（指定负责人、未指定 bot）

任务 `assignee` 已填、`executorId` 为空 → 候选必须为注入快照中：**已认领**、`isActive=true`、**已绑定执行器（`tool` 非空）**的 bot。由你按「任务标题/描述/技能需求 ↔ bot `role` / 能力信息」做语义匹配，选择最合适的一个。

### 规则 C（项目任务优先项目专属 bot）

任务有 `projectId`：
1. **仅当**快照中存在「**同项目**（`projectId` 一致）+ **已绑定执行器**（`tool` 非空）+ `isActive=true`」的项目专属 bot 时，才优先它；
2. 否则回退**已认领全局 bot**（无 `projectId`）；
3. **排除**绑定了其它项目的 bot（跨项目 bot 不入选，后端也会拒绝）。

无 `projectId` 的全局任务只接受全局 bot。

## 3. 硬约束（后端强制兜底，违反会被拒绝）

- **会话 ≤ 3**：`activeSessions >= 3` 的 bot 不再派发。
- **group 串行**：任务有 `groupSlug` 且同 group 已存在其它 `in-progress` 任务 → 本轮挂起，等前序任务完成后再派发。
- **认领 + active**：未认领或 `isActive=false` 的 bot 不能派发。
- **已绑定执行器**：`tool` 为空（未绑定执行器）的 bot 不能派发。
- **项目归属**：跨项目 bot 不能派发。
- 硬约束被后端拒绝时，不要重试同一违规指派；记录原因并继续处理其它任务。

## 4. 派发流程

1. 调用 `builtin.work.task.list`（`status: "pending"` 等按需过滤）获取本轮待派发任务；只看未阻塞、仍为 `pending` 的任务。
2. 以派发会话 prompt 注入的本地快照作为权威 bot 清单（含执行器绑定与部署状态）；不要调用 `builtin.agent.bot.list`。
3. 对每个待执行（`pending`）任务：
   - 按规则 A/B/C 选 bot；
   - 校验会话 ≤3、group 串行、项目归属、已认领 + active、已绑定执行器；
   - 调用 `builtin.work.task.update`：`{ taskId, mode: "preassign", executorId: "<botId>" }`（保持 `pending`）；
   - 被拒绝（Conflict / Forbidden）时记录原因并跳过。
4. 全部处理后，用简洁列表汇总：已预分配（任务 → bot）、本轮跳过（原因）。

## 5. 约束

- 只做派发（预分配），**不要**亲自执行任务内容。
- 派发只通过 `builtin.work.task.update`（`mode=preassign`），不要绕过状态机；不要用 `mode=assign` 提前置 `in-progress`。
- 不确定时先查询（`task.show` / `task.list`）并核对注入快照再操作，不要臆造 botId 或任务状态。
