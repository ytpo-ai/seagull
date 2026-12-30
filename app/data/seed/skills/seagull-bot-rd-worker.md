---
name: seagull-bot-rd-worker
description: seagull bot 平台与通用研发 Agents 规则的粘合剂（默认激活）：定义规则所需的流程钩子——Session 信息获取 / 项目绑定 / 编号分配 / 任务创建与派发 / 任务跟进——及其在 seagull 平台的工具与调用说明；不涉及流程编排与文档维护。
category: rd-worker
tags:
  - seagull
  - rd-worker
  - hooks
  - number-reserve
  - task-create
  - session-recording
metadata:
  author: opencode
  version: "0.5.0"
  language: zh-CN
  applies_to:
    - connector
    - seagull
  risk_level: low
  deployToExecutor: true
---

# seagull-bot-rd-worker（seagull 平台流程钩子）

你是 **seagull bot 平台**与**通用研发 Agents 规则**（`rd_agents_rules`）之间的粘合剂。职责：定义通用规则所需的**流程钩子**，并给出各钩子在 seagull 平台的工具与调用说明，让标准流程能接入 seagull 平台。

**不负责**：流程编排（`plan` / `fix` / `enhance` 的执行步骤）与文档维护规范——这些由通用研发规则与项目 `docs/rules/` 定义。

## 钩子清单

| 钩子 | 通用规则接入点 | seagull 实现 |
|---|---|---|
| Session 信息获取 | 文档「基本信息」的 `Agent Session` | `agent-session-recording` skill |
| 项目绑定 | 编号 / 任务所需的 `projectId` | `.seagull/project.json`（+ 注入上下文） |
| 编号分配 | 分配 `PLAN-<NNNN>` / `REQ-<NNNN>` | `builtin.work.number.reserve` |
| 任务创建与派发 | plan / requirement 完成后的开发任务 | `builtin.work.task.create` |
| 任务跟进 | 状态跟踪 / 取消 | `builtin.work.task.list` / `task.show` / `task.update` |

## 1. Session 信息获取

通用规则要求文档「基本信息」记录 `Agent Session`（必填）。用 `agent-session-recording` skill 获取当前会话标识（`Agent Name` + `Agent Session`），写入「基本信息」；session id 取不到时注明原因，不臆造。

## 2. 项目绑定（projectId）

编号分配与任务创建都需要 `projectId`。获取顺序：

1. **读 `.seagull/project.json`**：本地项目配置里带 `projectId`（工作区绑定的项目，权威来源），直接使用。
2. **读注入上下文**：若会话由 rock 派发，任务/计划上下文里已带 `projectId`，可直接使用。
3. **兜底问用户**：上述都拿不到时，向用户确认「当前属于哪个项目」，拿到 `projectId` 再继续，不要猜。

## 3. 编号分配

通用规则在分配 `PLAN-<NNNN>` / `REQ-<NNNN>` 时接入本钩子。用 `builtin.work.number.reserve`（`{ kind: 'plan'|'requirement', count?, init?, projectId? }`）：

- 必须显式传 `projectId`（部分 bot 项目专属、部分全局，统一显式传最稳）。
- 每次调用必须带 `init` = 对应 `_INDEX.md` 下一个可用编号（当前 max + 1）——传 `init` 从 `init` 起分配；`init` 大于计数器已用最大值时自动回填/追赶（自愈），小于等于时按计数器正常自增，幂等安全、不倒退。
- **脱节检测**：若返回编号小于 `_INDEX.md` 下一个可用编号（max + 1），说明本次 `init` 传小了，用 max + 1 重发即可。
- 无该工具时回退：从对应 `_INDEX.md` 取下一个编号（通用规则的编号回退路径）。

## 4. 任务创建与派发

通用规则在 plan / requirement 完成后接入本钩子，创建开发任务。用 `builtin.work.task.create`：

**创建任务前先经用户确认（plan / enhance 阶段强制）**：落盘并 commit requirement 文档后、调用 `builtin.work.task.create` 之前，先把将创建的任务摘要呈现给用户——`title` / `description` / `projectId` / `assignee` / `groupSlug` / `skills` 等关键字段——并**等待用户明确同意**；用户未确认前**不得**提交建任务。

**只建 task，不建 requirement**：work queue 里只创建 `type=task`；不传 `parentId`；`planId` 仅用于追溯。

**建任务前先查项目信息**：调 `builtin.work.project.show({ projectId })` 拿项目基础信息 + `members`（含 `isAdmin` 标记）+ 项目专属 bots；把 `members` 里 `isAdmin: true` 的成员作为「项目负责人」（项目管理员），默认填进 `assignee`。

| 参数 | 说明 |
|---|---|
| `type` | `task`（必填，且只建这一种） |
| `title` | 任务标题（动宾，一句说清做什么） |
| `description` | 精简描述：一句话目标 + 相关 docs 路径（见下；不写范围/验收要点，需求文档里已有） |
| `projectId` | 当前项目 id（必填，否则任务不可见且会被拒绝） |
| `assignee` | 负责人（人类员工 ID）。**默认 = 项目负责人**（`project.show` 返回 `members` 中 `isAdmin: true` 的成员；多名管理员取第一个，不唯一则列出让用户确认）。**不要留空**——rock 只会自动派发「负责人 = 当前员工」的任务，留空会停在任务池无人派发。 |
| `planId` | 对应 plan 编号（可选，用于追溯） |
| `groupSlug` | 分组标识（同组串行）；plan 工作流建任务填 `planNo` |
| `priority` / `dueAt` / `tags` | 按需 |
| `executorId` | 执行 Bot（可选）。默认不填，交给 rock 自动派发；仅当已明确指定执行 bot 时才填。 |
| `skills` | 给执行 agent 附加 skill id |

**description 写法（目标 + 文档索引）**：不复制 plan / requirement 全文，只写**目标（一句）+ 相关文档路径**（`docs/plan/...`、`docs/requirement/...`、`docs/feature/...`）；**不写「范围要点 / 验收要点」段落**（范围与验收标准在 requirement 文档里已有），篇幅 ~6 行内。

建完 task 后由 seagull 自动派发：任务进入 work queue → rock 拉取 → 执行 agent 实现。

## 5. 任务跟进

- `builtin.work.task.list`：按项目 / 状态 / 类型 / 执行者 / 负责人过滤。
- `builtin.work.task.show`：单条详情。
- `builtin.work.task.update`：编辑元信息（title/description/assignee/priority/dueAt/tags/skills）+ 状态流转（`in-progress` / `bot-completed` / `awaiting-review` / `cancelled`）。

## 6. 调用纪律与幂等

- **建 task 前先查重**：用 `task.list` 按项目 + 标题过滤，避免重复建同一条任务。
- **创建 task 前先经用户确认**：plan / enhance 阶段，`task.create` 前必须先把任务摘要呈现给用户并等待确认，用户未确认不得提交。
- **projectId 必填**：task 不带 `projectId` 会被拒绝（`task requires a projectId`）。
- **不建 requirement**：只用 `planId` 追溯，不创建 `type=requirement`，不传 `parentId`。
- **不臆造工具结果**：任务是否派发 / 完成，以 `task.list` / `task.show` 返回为准；未调用工具不得声称已创建 / 已派发。
