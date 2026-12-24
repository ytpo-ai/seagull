# Development: REQ-0260_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0260_DEVELOPMENT |
| 关联 Requirement | [REQ-0260](../requirement/REQ-0260_ROCK_ASSISTANT_AUTO_DISPATCH.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) · [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | opencode |
| Agent Session | ses_d5808ac6bffeprzJTapEVpl47K |
| 开发日期 | 2026-12-24 |
| 状态 | 已完成 |

## 2. 实现摘要

落地 PLAN-0306 / REQ-0260「Rock 专属助理自动派发」：Rock 侧新增编排轮询器与专属助理会话拉起，云端侧补齐 bot 清单负载字段、`task.update` 模式化入口与 work-queue 硬约束兜底。

- **Rock 编排轮询器**（`rock/packages/rock/rock-tasks/src/index.ts` + 新增 `orchestration.ts`）：
  - `Config.orchestrationIntervalMs`（默认 `60000`，`0` 关闭）在 `workspace.onReady` 后启动 `setInterval`，轮询员工可见任务；`orchestrationPolling` 防重入。
  - 发现未阻塞的 `pending`（待执行）/ `bot-completed`（待核验）任务时，拉起专属助理编排会话：复用 `assistant` preset + `seagull-cloud` provider + 助理模型/身份，会话 id 前缀 `assistant-orchestration-`，单飞（`orchestrationSessionId`，`turn/end` 或 `session/disposed` 释放）；prompt 拼入待处理任务清单（含 `planId`/`projectId`/`assignee`/`executorId`/`skills`/描述）、本地候选 bot 清单与可见项目，以及规则 A/B/C、会话≤3、plan 串行、派发/核验步骤。
  - 执行会话自动拉起：对 `in-progress` 且已有 `executorId` 的任务，按 `taskSessions` 跟踪已拉起会话；无活跃会话时校验工具绑定 / 项目归属 / bot 认领后调用既有 `launchSession(botId, task)`，`turn/end` / `session/disposed` 清理；任务离开 `in-progress` 时清理绑定。
  - `TaskSummary` 补 `planId`（并透出 `isBlocked`/`blockReason`），`registerSession` 支持编排会话无 `taskId` 注册。
- **云端 `agent.bot.list`**：每个 bot 条目补 `claimed`（`seat_claims` 判定）与 `activeSessions`（`connector_sessions` 中 `scenario=task-execution && status=active` 按 `agentId` 计数），保留既有 `capabilitySet`/`projectId`/`scope`/`tools`/`skills`/`identify`/`runtimeStatus`。
- **云端 `builtin.work.task.update`**：统一入口新增 `mode`（`edit`/`assign`/`transition`/`reprocess`）与 `executorId` 参数：`assign` 走 `workQueueService.run`（pending/in-progress → in-progress）；`transition` 走既有状态流转；`reprocess` 走新增 `workQueueService.reprocess`（仅 `bot-completed` → `in-progress`，保留原执行 bot，`note` 必填并写入 history）；`edit` 仅元信息；不传 `mode` 保持旧行为。`toSummary` 补 `planId`。
- **云端 work-queue 硬约束兜底**：`run` 与 `assign`（任务）统一走 `assertAssignable`：执行 bot 必须已认领（`seat_claims`）、存在且 `isActive=true`、项目归属匹配（项目任务接受同项目专属 bot 或全局 bot，全局任务只接受全局 bot，跨项目 bot 拒绝）、活跃任务会话 < 3（排除当前任务）、同 `planId` 无其它 `in-progress` 任务；违规抛 `ForbiddenException`/`ConflictException`。
- **云端 seed**：专属助理角色 `role-human-exclusive-assistant` tools 补 `builtin.agent.bot.list`，并将已下线的 `builtin.work.task.update-status` 收敛为 `builtin.work.task.update`；skills / defaultActiveSkillIds 补 `rock-task-orchestration`；新增 seed skill `app/data/seed/skills/rock-task-orchestration.md`（frontmatter 不设 `builtinForAllBots`/`deployToExecutor`，仅绑定专属助理角色）。
- **Connector Gateway DTO**：`toTaskDto` 透出 `planId`，供 Rock 编排 prompt 与 plan 串行展示使用。
- **范围说明**：`builtin.work.project.show` 属独立 requirement REQ-0262，本次不实现；REQ-0261（完工核验流程）复用本次已交付的 `mode=transition` / `mode=reprocess` 与编排会话基础设施。

## 3. 代码改动点

### Rock（rock 仓库，提交 `1807b254a9`）

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/src/orchestration.ts`（新增） | 编排纯函数：`ORCHESTRATION_SESSION_PREFIX`、`orchestrationTasks`（筛 pending/bot-completed 未阻塞）、`tasksAwaitingLaunch`（筛带 executor 的 in-progress）、`buildOrchestrationPrompt`（任务/候选 bot/项目/规则 A/B/C/会话≤3/plan 串行/派发与打回步骤） |
| `rock/packages/rock/rock-tasks/src/index.ts` | `Config.orchestrationIntervalMs`（默认 60000）+ 轮询器；`pollOrchestration`、`launchOrchestration`（assistant preset + 单飞 + `assistant-orchestration-` 会话 + `registerSession` 可无 taskId）、`autoLaunchTaskSession`（in-progress 无活跃会话 → `launchSession` + `taskSessions` 跟踪）、`trackActiveSession`/`forgetSession` 清理；`runTask` 记录任务会话；`launchSession` 返回 `SessionId` |
| `rock/packages/rock/rock-tasks/src/types.ts` | `TaskSummary` 新增 `planId?: string` |
| `rock/packages/rock/rock-tasks/src/tasks.ts` | `summaryFrom` 透出 `planId` / `isBlocked` / `blockReason` |
| `rock/packages/rock/rock-tasks/tests/orchestration.spec.ts`（新增） | 覆盖编排筛选、prompt 内容（planId/候选 bot/规则）、pending 自动拉起专属助理（单飞 + turn/end 释放 + 会话注册）、in-progress 自动拉起执行会话（assistant 壳/executionBotId/不重复拉起）、定时轮询触发 |

### 后端（seagull 云端）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | 注入 `SeatClaim`/`ConnectorSession`/`Agent` 模型；新增 `reprocess`（bot-completed → in-progress 保留 executor，`note` 写入 history）；新增 `assertAssignable` 硬约束校验并在 `run` / `assign`（task）调用 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.module.ts` | 注册 `SeatClaim`/`ConnectorSession`/`Agent` schema |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `update` 支持 `mode`（edit/assign/transition/reprocess）+ `executorId`；`applyStatusTransition` 支持 `executorId`；`toSummary` 补 `planId` |
| `app/backend/apps/agents/src/modules/tools/builtin/agent-tool-handler.service.ts` | 注入 `SeatClaim`/`ConnectorSession` 模型；`getAgentsMcpList` 每 bot 补 `claimed` + `activeSessions` |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | `builtin.work.task.update` schema 增加 `mode`（enum）与 `executorId`，更新描述/debugInput/note 说明 |
| `app/backend/apps/agents/src/modules/tools/tool.module.ts` | 注册 `SeatClaim`/`ConnectorSession` schema |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `toTaskDto` 与 item 类型补 `planId` |
| `app/data/seed/teams/base/roles.json` | 专属助理 tools 补 `builtin.agent.bot.list` + `builtin.work.task.update`；skills / defaultActiveSkillIds 补 `rock-task-orchestration` |
| `app/data/seed/skills/rock-task-orchestration.md`（新增） | 专属助理编排 skill：工具用法、规则 A/B/C、硬约束、待执行派发与待核验打回流程、汇总输出要求 |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 适配新构造参数；新增硬约束用例（未认领/非 active/跨项目/项目专属与全局 bot 边界/会话≥3/plan 串行）与 `reprocess` 用例 |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.spec.ts` | 新增 `mode=assign/reprocess/transition/edit`、非法 mode、`toSummary.planId` 用例 |
| `app/backend/apps/agents/src/modules/tools/builtin/agent-tool-handler.service.spec.ts` | 适配新构造参数；新增 `claimed` + `activeSessions` 输出与查询条件用例 |
| `rock/packages/rock/rock-tasks/tests/orchestration.spec.ts`（新增） | 见上 |

### 数据库 / Schema

无 schema / 字段变更（复用既有 `seat_claims`、`connector_sessions`、`work_items.planId`）。

## 4. 验证结果

- [x] 单元测试通过：
  - 后端 Jest：`apps/agents/src/modules/work-queue`、`tools/builtin/task-tool-handler.service.spec.ts`、`tools/builtin/agent-tool-handler.service.spec.ts`、`connectors/gateway` 共 5 个套件 / 96 个用例全绿。
  - Rock Vitest：`rock/packages/rock/rock-tasks/tests` 共 5 个文件 / 37 个用例全绿（含新增 `orchestration.spec.ts`）。
- [x] Lint / TypeCheck 通过：
  - 后端：改动文件 `npx eslint ...` 无告警；`npx tsc -p tsconfig.json --noEmit` 仅剩既有无关错误（`mcp-client.controller.ts` TS4053，与本次改动无关）。
  - Rock：改动文件 `oxlint` 无告警；`tsc -p packages/rock/rock-tasks/tsconfig.json --noEmit` 通过；pre-commit lefthook（lint/whitespace/vendor manifest）通过。
- [x] 功能验证（单测覆盖）：
  - pending 任务触发专属助理会话（`assistant` preset、`assistant-orchestration-` 前缀、prompt 含任务 + planId + 候选 bot + 规则），单飞防重复，`turn/end` 后释放。
  - 规则 A 后端强校验：未认领 / 非 active bot 被拒（`ForbiddenException`）。
  - 规则 C 后端强校验：跨项目 bot 被拒；同项目专属 bot 与全局 bot 放行；项目专属 bot 不可执行全局任务。
  - 会话≤3：活跃 `task-execution` 会话达到 3 个后拒绝派发。
  - plan 串行：同 `planId` 已有其它 `in-progress` 任务时拒绝派发。
  - 指派后执行会话自动拉起：`in-progress` 无跟踪会话时拉起 `launchSession`（壳=专属助理、`executionBotId`=执行 bot）并注册会话、跟踪任务，不重复拉起。
  - `task.update(mode=assign)` / `mode=reprocess`（保留原 bot + 打回 note）/ `mode=transition` / `mode=edit` 行为与非法参数校验。
  - `agent.bot.list` 每 bot 返回 `claimed` 与 `activeSessions`。

## 5. 踩坑记录

- Rock `rock-tasks` 测试中 `vitest` 不做完整 TS 类型检查且 `oxlint` 严格：测试事件对象避免 `as any`（改 `Session`/`SessionEvent` 断言）、`init?.body` 需按 string 解析、箭头函数单参数省略括号。
- 后端 `work-queue.service.spec.ts` 在大量用例中直接 `new WorkQueueService(...)`；新增构造参数后统一经 `createWorkQueueService` 辅助函数补齐 `SeatClaim`/`ConnectorSession`/`Agent` mock，避免逐个用例重复。
- `assign` 对 requirement 类型不做任务派发硬约束（仅 `type=task` 校验），保持既有「需求指派不触发 inner-message」行为。
- `task.update` 兼容旧调用（不传 `mode`）：元信息编辑 + 可选状态流转沿用旧语义；新调用方（专属助理 / skill）使用显式 `mode`。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
