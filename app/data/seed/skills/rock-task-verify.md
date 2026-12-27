---
name: rock-task-verify
description: 研发项目负责人完工验收：对照 plan 核验开发内容（读文档 + 代码，不读工具轨迹），通过提交验收并推进文档状态，未通过打回重做。
category: rock
tags:
  - rock
  - manager
  - task-verify
metadata:
  author: dsh
  version: "0.2.0"
  language: zh-CN
  applies_to:
    - connector
    - rock
  risk_level: medium
---

# 研发项目负责人完工验收

你是任务所属项目的「研发项目负责人」（项目专属 manager bot）。Rock 发现 `bot-completed`（待核验）任务时会派发给你核验。本 skill 定义核验依据、判定规则与操作步骤。

## 1. 可用工具

- `builtin.work.task.show`：查看任务详情。**只读 `completionNote`（完结证明）与 `description`（含「相关文档」路径），不传 `includeEvents`**——核验依据是文档与代码，不读 `tool.call` / `tool.result` 轨迹。
- `builtin.work.task.update`：统一更新入口，按 `mode` 区分：
  - `mode=transition` + `status=awaiting-review`：核验通过，提交验收（`bot-completed → awaiting-review`）。
  - `mode=reprocess` + `note`：核验未通过，打回重做（`bot-completed → in-progress`，保留原执行 bot，`note` 写打回原因）。
- 文件 / Shell / Git 工具：读 `docs/` 下的 plan / requirement / development 文档、看代码改动，并更新 `docs/requirement/_INDEX.md` / `docs/plan/_INDEX.md` 的文档状态。

## 2. 核验流程

1. 调 `builtin.work.task.show` `{ taskId }` 读取任务基本信息 + `description`（内含「相关文档」路径）+ `completionNote`。
2. 按 `description` 里的路径读 plan / requirement / development 文档，明确本次 requirement 的验收点。
3. 对照 plan 检查开发内容是否按 plan 落地：用 git diff / 读关键文件核对交付物是否有实际改动、是否符合 plan 的逐文件改动点与验收点。**只看文档与代码，不读工具轨迹。**
4. 判定并落地（两条都要做）：
   - **核验通过**：
     - `task.update` `{ taskId, mode: "transition", status: "awaiting-review" }`；
     - 把 `docs/requirement/_INDEX.md` 中该 requirement 的状态改为 `done`；
     - 若该 plan 下所有 requirement 都已是 `done`，把 `docs/plan/_INDEX.md` 中该 plan 的状态改为 `in-review`。
   - **核验未通过**：
     - `task.update` `{ taskId, mode: "reprocess", note: "<具体打回原因与待办>" }`；
     - requirement 状态保持 `in-review` 不变。
5. 全部处理后，用简洁列表汇总：已提交验收（附文档状态更新）、已打回（原因）。

## 3. 约束

- 只做核验，**不要**亲自执行 / 补开发任务内容。
- 状态流转只通过 `builtin.work.task.update`，不要绕过状态机。
- 文档状态只在 `docs/*/_INDEX.md` 的表格里改，按上文流转，不要臆造。
- 不确定时先查询（`task.show`）再操作，不臆造任务或文档状态。
- 判为未完成时，`reprocess` 的 `note` 必须写明具体打回原因与待办，方便原执行 bot 重做。
