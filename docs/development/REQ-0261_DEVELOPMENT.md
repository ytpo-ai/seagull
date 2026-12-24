# Development: REQ-0261_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0261_DEVELOPMENT |
| 关联 Requirement | [REQ-0261](../requirement/REQ-0261_TASK_COMPLETION_VERIFY.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) · [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | opencode |
| Agent Session | ses_d57f69122ffej6Tvg85f7cLXIW |
| 开发日期 | 2026-12-24 |
| 状态 | 已完成 |

## 2. 实现摘要

落地 PLAN-0306 / REQ-0261「完工核验（bot-completed → 提交验收 / 打回重做）」：复用 REQ-0260 已交付的编排轮询器、专属助理会话拉起与 `task.update(mode=transition|reprocess)`，补齐核验所需的「完结证明 + 任务工作记录」读取能力，并贯通「bot-completed 自动触发核验 → 通过提交验收 / 不通过打回保留原 bot 重做」的端到端流程与测试。

- **云端核验依据（`task.show`）**：`TaskToolHandler.get` 返回 `history`（含各次流转 note）与 `completionNote`（最近一条 `action=bot-completed` 的完结证明）；新增可选参数 `includeEvents=true`，附带 `workQueueService.listTaskEvents` 的 `tool.call` / `tool.result` 轨迹，供专属助理对照任务要求核验，而不是只信完结证明自述。
- **云端 `task.update(mode=reprocess)`**：沿用 REQ-0260 已实现的 `workQueueService.reprocess`（仅 `bot-completed` → `in-progress`，`executorId` 保持不变，打回 `note` 写入 `history.note` 与 `reason`），并在单测中确认打回保留原 bot。
- **Rock 编排轮询器与核验 prompt**：沿用 `orchestrationTasks` 对 `bot-completed` 的扫描与专属助理会话拉起（单飞、`assistant-orchestration-` 前缀）；编排 prompt 的待核验规则明确要求调 `task.show` `{ taskId, includeEvents: true }` 读取完结证明与工作记录，真完成走 `mode=transition, status=awaiting-review`，未完成走 `mode=reprocess` 并写明具体打回原因与待办。
- **专属助理 seed skill**：`rock-task-orchestration` 补齐核验依据（`completionNote` / `history` + `events` 轨迹）与核验判定步骤、打回保留原 bot 说明。
- **范围说明**：REQ-0260 已实现的基础设施（轮询器扫描 `bot-completed`、`reprocess` 状态迁移、硬约束）本次直接复用；本次补齐核验数据读取、prompt/skill 核验指令与端到端测试。

## 3. 代码改动点

### Rock（rock 仓库）

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/src/orchestration.ts` | 编排 prompt 待核验规则：改为调用 `builtin.work.task.show` `{ taskId, includeEvents: true }` 读取完结证明（`completionNote` / history note）与 `events`（tool.call/tool.result 轨迹）；明确真完成 → `mode=transition, status=awaiting-review`，未完成 → `mode=reprocess` 打回 in-progress 保留原执行 bot |
| `rock/packages/rock/rock-tasks/tests/orchestration.spec.ts` | 新增 prompt 核验断言与 `bot-completed` 标注用例；新增控制器用例：`bot-completed` 自动拉起专属助理核验会话 → 打回为 `in-progress`（executorId 不变）后自动以同一执行 bot 拉起执行会话；核验通过转 `awaiting-review` 后不再编排 |

### 后端（seagull 云端）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `get` 返回 `history` + 最近完结证明 `completionNote`；`includeEvents=true` 时附带 `listTaskEvents` 工作记录 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | `builtin.work.task.show` description 与参数 schema 增加 `includeEvents`（boolean，核验 bot-completed 时传 true） |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.spec.ts` | 新增 `TaskToolHandler.get` 用例：返回 `history`/`completionNote`、`includeEvents` 附带 events、缺 taskId 报错 |

### Seed

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/skills/rock-task-orchestration.md` | 补齐核验依据读取方式（`task.show` 含 `completionNote` + `includeEvents: true` 的 `events` 轨迹）、核验判定步骤与打回说明 |

### 数据库 / Schema

无 schema / 字段变更（复用 `work_items.history`、connector events）。`builtin.work.task.show` 的 `includeEvents` 为工具入参，无新增工具。

## 4. 验证结果

- [x] 单元测试通过：
  - 后端 Jest：`task-tool-handler.service.spec.ts` 17 用例全绿（含新增 `get` 核验依据用例）。
  - Rock Vitest：`rock/packages/rock/rock-tasks/tests` 5 文件 / 40 用例全绿（含新增 3 个核验流程用例）。
- [x] Lint / TypeCheck 通过：
  - 后端改动文件 `npx eslint ...` 无告警。
  - Rock 改动文件 `pnpm exec oxlint ...` 无告警；`tsc -p packages/rock/rock-tasks/tsconfig.json --noEmit` 通过。
- [x] 功能验证（单测覆盖）：
  - `bot-completed` 任务自动触发专属助理核验会话（prompt 含完结证明与工作记录读取指令、通过/打回调用方式）。
  - 核验通过 → `awaiting-review`，后续轮询不再编排/拉起执行会话。
  - 核验不通过 → `reprocess` 打回 `in-progress`，`executorId` 保持不变（不写 `$set.executorId`），打回原因写入 `history.note`（work-queue 单测），随后自动以同一原 bot 拉起执行会话重做。
  - 重复自报幂等：沿用既有 `markBotCompleted` 幂等（非 `in-progress` 不流转）。

## 5. 踩坑记录

- `task.show` 原本仅返回 `toSummary`（无 `history`），专属助理无法读完结证明；在 `get` 层补充 `history` / `completionNote` 并保持 `list`/`create`/`update` 摘要不变。
- 工作记录 `listTaskEvents` 原仅暴露为 HTTP 端点，未在 MCP 工具中暴露；通过 `task.show` 可选参数 `includeEvents` 复用，不新增工具、不改专属助理权限清单。
- Rock 仓库存在未提交的无关改动 `packages/rock/rock-tasks/tests/project-token.spec.ts`，提交时仅 `git add` 本次改动文件，避免误带入。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
