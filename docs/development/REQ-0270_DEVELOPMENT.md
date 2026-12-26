# Development: REQ-0270_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0270_DEVELOPMENT |
| 关联 Requirement | [REQ-0270](../requirement/REQ-0270_SPLIT_DISPATCH_VERIFY_SKILL.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | opencode |
| Agent Session | ses_d52bfb6abffeSg5fcDdekBN19D |
| 开发日期 | 2026-12-25 |
| 状态 | 已完成 |

## 2. 实现摘要

落地 PLAN-0306 §10 / REQ-0270「拆分派发/验收 skill + 精简编排提示词」：把合并的 `rock-task-orchestration` 拆成 `rock-task-dispatch`（派发）与 `rock-task-verify`（验收），Rock `rock-tasks` 的编排轮询拆成独立的派发/核验两段触发与单飞会话，prompt 精简为最小触发指令（按需 `skill-get` 取 skill 全文）。

- **云端 seed**：删除 `rock-task-orchestration.md`，新增 `rock-task-dispatch.md`（工具 + 规则 A/B/C + 硬约束 + 派发流程）与 `rock-task-verify.md`（核验依据 + 判定 + 通过/打回流程）；`roles.json` 专属助理 `skills` 引用两个新 skill，`defaultActiveSkillIds` 移除编排 skill（仅保留 `rock-assistant-work-guidance`）；`manifest.json` 版本 26 → 27 并记录 changelog。
- **Rock `orchestration.ts`**：`orchestrationTasks` 拆为 `tasksAwaitingDispatch`（未阻塞 `pending`）与 `tasksAwaitingVerification`（未阻塞 `bot-completed`）；`ORCHESTRATION_SESSION_PREFIX` 拆为 `DISPATCH_SESSION_PREFIX = 'assistant-dispatch-'` / `VERIFY_SESSION_PREFIX = 'assistant-verify-'`；`buildOrchestrationPrompt`（含 tasks/bots/projects 清单与内联规则）重写为 `buildDispatchPrompt()` / `buildVerifyPrompt()`，只含一句最小触发指令（指明对应 skill slug + 用 `skill_get` 取全文后照做）。
- **Rock `index.ts`**：`pollOrchestration` 保留执行会话自动拉起与 `taskSessions` 清理；「pending 触发派发」与「bot-completed 触发核验」拆成两段独立单飞（`dispatchSessionId` / `verifySessionId`），互不阻塞；`launchOrchestration` 拆成参数化的 `launchAssistantSession(prefix, prompt)`（调用点不再传 `listBots()` / `listProjects()`）；`trackActiveSession` / `forgetSession` 按两个单飞字段分别释放。
- **方案决策（与用户确认）**：skill 激活改按需 `skill-get`；验收暂仍绑专属助理；`autoAssignEnabled` 暂保持单开关同时控派发 + 核验两个 poll。

## 3. 代码改动点

### Seed（seagull 云端）

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/skills/rock-task-orchestration.md` | 删除（拆成下面两个） |
| `app/data/seed/skills/rock-task-dispatch.md`（新增） | 派发 skill：`task.list` / `task.show` / `bot.list` / `task.update(mode=assign)` 工具说明、规则 A/B/C、会话≤3 + group 串行 + 认领/项目归属硬约束、派发流程与汇总、约束 |
| `app/data/seed/skills/rock-task-verify.md`（新增） | 验收 skill：`task.show`（`completionNote` + `includeEvents: true` 的 `events` 轨迹）核验依据、真完成 `mode=transition, status=awaiting-review` / 未完成 `mode=reprocess, note=打回原因`（保留原 bot）、汇总与约束 |
| `app/data/seed/teams/base/roles.json` | 专属助理 `skills` 用 `rock-task-dispatch` + `rock-task-verify` 替换 `rock-task-orchestration`；`defaultActiveSkillIds` 移除编排 skill |
| `app/data/seed/manifest.json` | `version` 26 → 27，新增 v27 changelog |

### Rock（rock 仓库）

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/src/orchestration.ts` | 新增 `DISPATCH_SESSION_PREFIX` / `VERIFY_SESSION_PREFIX`；`tasksAwaitingDispatch` / `tasksAwaitingVerification` 替代 `orchestrationTasks`；`buildDispatchPrompt()` / `buildVerifyPrompt()` 替代 `buildOrchestrationPrompt`（删除 tasks/bots/projects 输入与内联规则、formatTask/formatBot 辅助） |
| `rock/packages/rock/rock-tasks/src/index.ts` | 单飞字段 `orchestrationSessionId` → `dispatchSessionId` + `verifySessionId`；`pollOrchestration` 分别触发派发/核验会话（各自单飞、互不阻塞）；`launchOrchestration` → `launchAssistantSession(prefix, prompt)`（不再拉取 bots/projects）；`trackActiveSession` / `forgetSession` 分别释放两个单飞绑定 |
| `rock/packages/rock/rock-tasks/tests/orchestration.spec.ts` | 同步 helper 断言（拆分后的选择函数与最小 prompt 断言）；控制器用例改为断言独立会话前缀 `assistant-dispatch-` / `assistant-verify-`、最小 prompt（无 taskId/描述/groupSlug/bot 名，仅 skill slug 与 `skill_get`）；新增派发/核验并发各自独立单飞、打回后重派发路径 |

### 数据库 / Schema

无 schema / API 改动（复用 `builtin.work.task.*`、`builtin.agent.bot.list`、`skill_get`）。

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过（单测覆盖）
- 验证说明：
  - `pnpm exec vitest run packages/rock/rock-tasks/tests/`：5 文件 / 47 用例全绿（含增量用例：派发/核验独立单飞会话互不阻塞、最小 prompt 不含 taskId/描述/groupSlug/bot 名、打回后重派发/重核验）。
  - `pnpm exec tsc -b packages/rock/rock-tasks/tsconfig.json`：通过。
  - `oxlint` 仅报既有 `setAutoAssignEnabled` 的 `require-await` 与 `mountAssistantMcp` 可选链告警（main 基线已存在，本次未引入新告警）。
  - `roles.json` / `manifest.json` JSON 校验通过；seed skills 目录 21 个文件（原含 orchestration，现拆为 dispatch + verify 净增 1）。

## 5. 踩坑记录

- Rock 仓库主工作目录当前停在 `PLAN-0307`，本需求在 `.agents/worktrees/rock-PLAN-0306-feat-rock-assistant-orchestration` 新建/使用 `PLAN-0306/feat/rock-assistant-orchestration` 分支（基于 `main`）开发，避免影响主目录工作区。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
