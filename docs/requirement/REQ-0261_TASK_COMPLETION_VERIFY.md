# Requirement: REQ-0261_完工核验（bot-completed → 提交验收 / 打回重做）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0261 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) · [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-a624c962-1bff-4752-8ff0-5081c0dff521 |
| 状态 | draft |
| 创建日期 | 2026-12-24 |
| 最后更新 | 2026-12-24 |

## 2. 需求描述

### 2.1 背景

执行 bot 完工后经 `task.update(status=bot-completed, note=完结证明)` 自报（REQ-0256），任务停在「Bot完成」列，无人判断「是否真如 bot 所言完成」。由专属助理核验：真完成提交验收，未完成打回重做。

### 2.2 目标

- Rock 轮询检测 `bot-completed` 任务，有则拉起专属助理会话核验。
- 专属助理读完结证明（`note`）+ 任务工作记录（`listTaskEvents` 的 tool.call/result 轨迹）判定：
  - 真完成 → `task.update(mode=transition, status=awaiting-review)`（提交验收）。
  - 未完成 → `task.update(mode=reprocess)`（打回 `in-progress`，保留原 bot 重做，附打回原因）。

### 2.3 验收条件

- [ ] bot 自报 `bot-completed` 后，Rock 自动拉起专属助理会话核验。
- [ ] 核验通过 → 任务状态变为 `awaiting-review`（提交验收）。
- [ ] 核验不通过 → 任务状态变为 `in-progress`（打回重做），且 `executorId` 保持原 bot 不变。
- [ ] 打回需附原因（写入 history.note，可追溯）。
- [ ] 重复自报幂等：非 `bot-completed` 状态不重复核验（复用现有 `markBotCompleted` 幂等）。

## 3. 技术方案摘要

复用 REQ-0260 的编排轮询器与拉起专属助理会话基础设施，扩展其扫描范围与编排 prompt：

- 轮询器同时扫描 `bot-completed` 状态任务。
- 编排 skill（`rock-task-orchestration`）新增「完工核验」指令：读 `task.show`（含 note 完结证明）+ `task` 工作记录 → 判定 → 调 `task.update`。
- `task.update` 的 `mode=transition`（`status=awaiting-review`）与 `mode=reprocess`（`bot-completed → in-progress` 保留 executor）承载核验结果落地。

### 影响范围

- **Rock**：`rock-tasks`（轮询器扫描范围 + 核验 prompt）。
- **云端**：`work-queue`（新增 `reprocess` 转移，保留 executor）、`task-tool-handler`（`mode=reprocess`）。
- **Seed**：`rock-task-orchestration` skill 核验段。
- **数据库**：无 schema 变更。
- **API/工具**：复用 `task.update`（`mode=transition` / `mode=reprocess`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0261_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 核验依赖 REQ-0260 的编排轮询器 + 拉起专属助理会话基础设施。
- 「真完成」的判定是语义判断，由专属助理 LLM 依据完结证明 + 工作记录完成；不新增确定性完成校验。
- 打回保留原 bot（`reprocess` 不转移 executorId），符合「让 bot 重新处理」。
