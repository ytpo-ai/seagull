# Development: REQ-0272_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0272_DEVELOPMENT |
| 关联 Requirement | [REQ-0272](../requirement/REQ-0272_DISPATCH_LOCAL_BOTS_AND_DEFER_INPROGRESS.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | opencode |
| Agent Session | ses_d4c078b81ffedcnAlS3fpSbiK7 |
| 开发日期 | 2026-12-27 |
| 状态 | 已完成（后端预分配原语 + 派发 skill + Rock 统一快照 / 派发编排） |

## 2. 实现摘要

落地 REQ-0272 全链路：后端预分配原语、派发 skill 更新，以及 Rock 侧本地统一快照与派发编排改造。

### 2.1 后端 + 派发 skill

落地 REQ-0272 的后端部分与派发 skill 更新：

- **预分配原语**：gateway 新增 `POST /v1/connectors/gateway/tasks/:id/assign`，委托 `ConnectorGatewayService.assignTask` → `WorkQueueService.assign`：保持当前状态（`pending`）、写入 `executorId`、history 记 `assigned`，不置 `in-progress`；`/run` 语义保持 `run()`（置 `in-progress`）不变。
- **task.update 新增 `mode=preassign`**：`executorId` 必填，走 `workQueueService.assign`（保持 `pending`，不调用 `run`）；`mode=assign` 仍走 `run` 置 `in-progress`。同步更新 `TASK_UPDATE_MODES` 与 `builtin.work.task.update` catalog schema / 描述。
- **派发 skill**：`rock-task-dispatch.md` 去掉 `builtin.agent.bot.list`，改为使用派发会话 prompt 注入的本地快照（`.rock/bots.json`，含 `tool` 绑定与 `deployment`）；规则 C 收紧为「同项目 + 已绑定执行器（`tool` 非空）+ `isActive`」才优先项目专属 bot，否则回退已认领全局 bot；派发动作改为 `task.update(mode=preassign, executorId)`。

### 2.2 Rock（`rock` 仓库，分支 `PLAN-0306/feat/rock-assistant-orchestration`，commit `dd75db3de0`）

- **统一快照**：`rock-bot-manager` 新增 `UnifiedBotSnapshot` / `JsonFileUnifiedBotStore`（`.rock/bots.json`，原子写）、`buildUnifiedSnapshot` / `diffUnifiedSnapshot` / `hasUnifiedChanges`；`listBotsUnified` 后按 id diff 落盘，Host 侧暴露 `getUnifiedSnapshot()`；旧 `bots.json` / `bindings.json` / `deployments.json` 首次加载自动迁移进统一快照并保留兼容读取。
- **派发编排**：`rock-tasks` 派发 prompt 注入本地快照（剔除 LLM 凭证，不调用 `bot.list`）；`tasksAwaitingDispatch` 收紧为 `pending && executorId 为空`，`tasksAwaitingLaunch` 覆盖 `executorId 非空 && {pending, in-progress}`；预分配 `pending` 任务在 `launchSession` 成功后调 gateway `/run` 置 `in-progress`，失败保持 `pending` 下轮重试。
- **单飞幂等**：`dispatchSessionId` / `verifySessionId` 不再在 `turn/end` 释放，改为 `session/disposed`（`forgetSession`）释放 + `orchestrationStaleMs`（默认 10 分钟）stale 超时兜底；派发进行中下一轮直接跳过并记 `dispatch.skip`。
- **分派日志**：`RotatingJsonlLog` 落 `.rock/dispatch-log.jsonl`（`keyOf=taskId`，记录带 `taskNumber` + `botNo`），覆盖 `dispatch.start` / `dispatch.skip` / `task.preassign` / `task.launch` / `task.run` / `task.skip` / `task.error`；提供 `listDispatchLog(offset, limit, taskId?)` / `countDispatchLog(taskId?)` 分页查询；无 pending 任务不拉派发会话、不写日志。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.controller.ts` | 新增 `@Post('gateway/tasks/:id/assign')` → `assignTask`，body 同 `/run`（`employeeId` + `agentBotId` 必填） |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | 新增 `assignTask(taskId, employeeId, agentBotId)`：员工可见性校验后调 `workQueueService.assign(taskId, agentBotId)`，保持状态并写 `executorId`，返回任务 DTO |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `TaskUpdateMode` / `TASK_UPDATE_MODES` 新增 `preassign`；`mode=preassign` 校验 `executorId` 必填并调 `workQueueService.assign(taskId, executorId, by, audit)`；`mode=assign` 保持 `run()` |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | `builtin.work.task.update` description / `mode` 枚举 / `executorId` 描述补 `preassign` |

### Seed / Skill

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/skills/rock-task-dispatch.md` | 移除 `bot.list`，改述为使用注入本地快照；规则 A/B/C 补已绑定执行器门槛（规则 C：同项目 + `tool` 非空 + `isActive` 才优先项目专属 bot）；派发动作改 `mode=preassign`；汇总改「已预分配」 |

### Rock（`rock/packages/rock/`）

| 文件 | 改动说明 |
|------|----------|
| `rock-bot-manager/src/types.ts` | 新增 `UnifiedBotSnapshot` / `UnifiedBotEntry` / `UnifiedBotDeployment` |
| `rock-bot-manager/src/store.ts` | 新增 `JsonFileUnifiedBotStore`（`.rock/bots.json`）、`buildUnifiedSnapshot` / `diffUnifiedSnapshot` / `hasUnifiedChanges` |
| `rock-bot-manager/src/service.ts` | `load()` 优先读统一快照并迁移旧三文件；本地 bot / 绑定 / 部署变更写入统一快照 |
| `rock-bot-manager/src/index.ts` | `listBotsUnified()` 后 sync 快照、暴露 Host 侧 `getUnifiedSnapshot()`，CRUD/绑定/部署后 reload 快照 |
| `rock-tasks/src/orchestration.ts` | `tasksAwaitingDispatch` 改为 `pending && executorId 空`；`tasksAwaitingLaunch` 覆盖 `pending/in-progress` + 有 executor；`buildDispatchPrompt(snapshot)` 注入脱敏本地快照 |
| `rock-tasks/src/types.ts` | 新增 `DispatchSkipReason` / `DispatchLogRecord` |
| `rock-tasks/src/index.ts` | 派发读本地快照；预分配 pending 任务拉起会话成功后调 `/run`；单飞锁改 `session/disposed` + stale 超时；接入 `RotatingJsonlLog` 分派日志与分页查询；`postTaskAction` 扩展 `assign` |
| `rock-bot-manager/tests/unified-snapshot.spec.ts`、`rock-tasks/tests/orchestration.spec.ts` | 新增统一快照迁移/落盘、预分配延迟 in-progress、单飞幂等、分派日志分页等用例 |

### 数据库 / Schema

无 schema 变更。

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过（本次改动 ESLint 无告警；`tsc --noEmit` 仅余既有无关 `mcp-client` TS4053）
- [x] 功能验证通过（单测覆盖）
- 验证说明：
  - `npx jest connector-gateway.{controller,service}.spec.ts task-tool-handler.service.spec.ts work-queue.service.spec.ts --runInBand`：4 套件 / 103 用例全绿。
  - 新增用例覆盖：controller `/assign` 转发与参数校验；service `assignTask` 调 `assign` 保持 `pending` 且不调 `run`、越权 bot 403；`task.update` `mode=preassign` 必填 `executorId` 且委托 `assign`；work-queue `assign` 保持 `pending`、写 `executorId`、history `assigned`。
  - Rock 侧：`pnpm exec vitest run packages/rock/rock-bot-manager/tests packages/rock/rock-tasks/tests`：20 套件 / 174 用例全绿；`pnpm exec tsc -b packages/rock/rock-bot-manager/tsconfig.json packages/rock/rock-tasks/tsconfig.json` 通过。

## 5. 踩坑记录

- 需求文档与 `_INDEX.md` 修改原先停留在主工作目录未提交，已在本次开发 worktree 中一并落盘提交，保证 plan 分支文档链路完整。
- `WorkQueueService.assign` 签名为 `(id, executorId, by = '', audit?)`；`task.update mode=preassign` 传 `by=agentId` + bot-mcp audit，保证 history 审计四要素完整。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
