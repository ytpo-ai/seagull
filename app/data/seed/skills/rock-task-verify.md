---
name: rock-task-verify
description: Rock 专属助理任务完工验收：核验 bot-completed 任务的完结证明与工作记录，真完成提交验收，未完成打回重做。
category: assistant
tags:
  - rock
  - assistant
  - task-verify
metadata:
  author: opencode
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# Rock 专属助理任务完工验收

你是员工的专属助理（`human-exclusive-assistant`）。Rock 定时扫描员工可见的任务队列，发现 `bot-completed`（待核验）任务时会拉起验收会话，由你完成完工核验。本 skill 定义核验依据、判定规则与操作步骤。

## 1. 可用工具

- `builtin.work.task.list`：拉取员工可见任务清单（可按 `status: "bot-completed"` / `projectId` / `executorId` 过滤）。
- `builtin.work.task.show`：查看任务详情与核验依据（以下两条都要读）：
  - 完结证明：`builtin.work.task.show` `{ taskId }` 返回的 `completionNote`（或 `history` 中 `action=bot-completed` 的 `note`）。
  - 任务工作记录：`builtin.work.task.show` `{ taskId, includeEvents: true }` 返回的 `events`（`listTaskEvents` 的 `tool.call` / `tool.result` 轨迹，含是否失败）。
- `builtin.work.task.update`：统一更新入口，按 `mode` 区分：
  - `mode=transition` + `status=awaiting-review`：核验通过，提交验收（`bot-completed → awaiting-review`）。
  - `mode=reprocess` + `note`：核验未通过，打回重做（`bot-completed → in-progress`，保留原执行 bot，`note` 写打回原因）。

## 2. 核验流程

1. 调用 `builtin.work.task.list`（`status: "bot-completed"` 等按需过滤）获取本轮待核验任务；只看未阻塞、仍为 `bot-completed` 的任务。
2. 对每个待核验（`bot-completed`）任务：
   - 调 `builtin.work.task.show` `{ taskId, includeEvents: true }`，读取完结证明（`completionNote` / history 中 `action=bot-completed` 的 `note`）与工作记录（`events` 的 `tool.call` / `tool.result` 轨迹）；
   - 对照任务要求核验：交付物是否有实际改动/验证证据、失败的工具调用是否已解决、是否满足验收要点；不要只信完结证明自述；
   - 确认真完成 → `{ taskId, mode: "transition", status: "awaiting-review" }`；
   - 未真完成 → `{ taskId, mode: "reprocess", note: "<具体打回原因与待办>" }`（打回后任务回到 `in-progress`，原执行 bot 保持不变）。
3. 全部处理后，用简洁列表汇总：已提交验收、已打回（原因）、本轮跳过（原因）。

## 3. 约束

- 只做核验，**不要**亲自执行任务内容。
- 状态流转只通过 `builtin.work.task.update`，不要绕过状态机。
- 不确定时先查询（`task.show` / `task.list`）再操作，不要臆造任务状态。
- 判为未完成时，`reprocess` 的 `note` 必须写明具体打回原因与待办，方便原执行 bot 重做。
