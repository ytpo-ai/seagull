# Requirement: REQ-0272_Rock 派发本地化 + in-progress 延迟

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0272 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) · [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md)（enhance） |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-eccbf02f-3872-4f16-b2a2-ce9c25495ed6 |
| 状态 | in-progress |
| 创建日期 | 2026-12-26 |
| 最后更新 | 2026-12-26 |

## 2. 需求描述

### 2.1 背景

REQ-0260 的自动派发依赖云端 `builtin.agent.bot.list` MCP：专属助理会话经 MCP 拉取 bot 清单做规则 A/B/C 选人，再 `task.update(mode=assign)` 直接置 `in-progress`。存在两个问题：

1. **派发数据源在云端、不完整**：`builtin.agent.bot.list` 不返回 Rock 本地的「执行器绑定（toolType）」与「部署状态」，派发无法判断一个项目专属 bot 是否真的「绑定了 agent 执行器、可用」。派发给「已认领 + active + 同项目」但未绑定执行器的 bot 后，Rock 侧 `launchSession` 会因 `resolveToolType === undefined` 跳过，任务卡在 `in-progress`。
2. **状态流转过早**：派发即置 `in-progress`，而真正拉起执行会话发生在下一轮轮询；会话拉起失败时任务已处于 `in-progress` 被搁置。

本需求把「派发选人」的数据源切到 Rock 本地统一快照，并把 `in-progress` 状态流转推迟到执行会话真正拉起之后。

### 2.2 目标

1. 本地维护统一 `.rock/bots.json`（合并 bot 身份 + 执行器绑定 + 部署状态），作为派发与 UI 的本地唯一数据源。
2. 派发**不再依赖 `builtin.agent.bot.list` MCP**：把本地快照注入专属助理派发会话 prompt，仍由 assistant 做能力语义匹配选 bot，但 bot 数据来自本地快照。
3. 派发只「预分配」：写 `executorId` 并保持 `pending`；`in-progress` 在 Rock 真正拉起执行会话后、调用 gateway `/run` 时才置。
4. 派发幂等：派发会话未结束时，下一轮轮询直接跳过（不重复派发同一任务），并输出结构化分派日志。

### 2.3 验收条件

- [ ] `.rock/bots.json` 统一快照：每次 bot 列表同步后落盘，含全部 bot（local / claimed / assistant）的 `id/name/no/role/source/projectId/isActive` + `tool.toolType`（绑定）+ `deployment`（状态）。
- [ ] 派发会话 prompt 注入本地快照；`rock-task-dispatch` skill 不再调用 `builtin.agent.bot.list`。
- [ ] 规则 C 生效：项目任务仅在有「同项目且已绑定执行器（toolType 非空）且 active」的项目专属 bot 时优先它，否则回退已认领全局 bot。
- [ ] 派发只 `mode=preassign`（保持 `pending`、写 `executorId`），不置 `in-progress`。
- [ ] 执行会话真正拉起成功后，Rock 调 gateway `/run` 置 `in-progress`。
- [ ] 会话拉起失败的预分配任务停留在 `pending`，可被下一轮重试，不再卡 `in-progress`。
- [ ] 派发会话进行中时，下一轮轮询直接跳过（`dispatchSessionId` 单飞锁不提前释放，同一任务不被重复派发）。
- [ ] `tasksAwaitingDispatch` 只选 `pending` 且 `executorId` 为空的任务（已预分配的不再入派发候选）。
- [ ] 分派日志可追溯：每轮派发的「跳过原因 / task→bot / 预分配失败原因」有结构化日志。

## 3. 技术方案摘要（文件级指导）

### 3.1 后端（Seagull）

**新增「预分配保持 pending」原语**（`assign` 已存在，只差暴露）：

1. `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.controller.ts`
   - 新增 `@Post('gateway/tasks/:id/assign')`，body 同 `run`（`{ employeeId?, agentBotId }`），转 `connectorGatewayService.assignTask`。

2. `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts`
   - 新增 `assignTask(taskId, employeeId, agentBotId)`：调 `this.workQueueService.assign(taskId, agentBotId)`（保持当前状态、写 `executorId`、history action=`assigned`），返回任务摘要。`runTask` 保持 `workQueueService.run`（置 `in-progress`）不变。

3. `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts`
   - `update()` 的 `mode` 枚举新增 `'preassign'`：`mode=preassign` 时 `executorId` 必填，调 `this.workQueueService.assign(taskId, executorId, audit)`（保持 `pending`）；`mode=assign` 保持现有 `run()`（`in-progress`）语义不变。
   - 同步更新 `TASK_UPDATE_MODES` 与 `builtin-tool-definitions.ts` 中 `task.update` 的 schema 描述。

> 说明：`work-queue.service.ts` 的 `assign()` 已实现「保持状态、写 executorId」，无需改；`assertAssignable`（认领 + active + 项目归属 + 会话≤3 + group 串行）继续由 `assign()`/`run()` 共用。

### 3.2 Rock 本地统一快照（`.rock/bots.json`）

4. `rock/packages/rock/rock-bot-manager/src/types.ts`
   - 新增 `UnifiedBotSnapshot` 与 `UnifiedBotEntry`：每条含 `id/name/no?/role?/source/projectId?/isActive/llm?/modelId?/tool?/deployment?`。`deployment` 取 `DeploymentRecord` 摘要（`status/toolType/deployedModel/deployedProtocol/deployedSkills/updatedAt/error?`）。

5. `rock/packages/rock/rock-bot-manager/src/store.ts`
   - 新增 `UnifiedBotStore`（`load()/save()`，复用现有 `JsonFile*Store` 的原子写 `temp+rename` 模式），落盘 `.rock/bots.json`。
   - 提供 `buildUnifiedSnapshot(unifiedRows, deployments)` 纯函数：把 `buildUnifiedBots()` 结果 + `DeploymentRecord` 合并成快照。

6. `rock/packages/rock/rock-bot-manager/src/index.ts`
   - `listBotsUnified()` 计算完后，调用一次 `syncUnifiedSnapshot()`：读旧快照 → 与 `buildUnifiedBots` + `service.listDeployments()` 对比（按 `id` diff：新增/更新/删除）→ 写回 `.rock/bots.json`。
   - 新增 Host 侧只读方法 `getUnifiedSnapshot(): UnifiedBotSnapshot`（供 `rock-tasks` 派发读取，不依赖云端）。
   - 保留本地自定义 bot 的 CRUD；`bindings.json` / `deployments.json` 的读写逻辑迁移/合并到统一快照（`bindings` 并入 `tool.toolType`，`deployments` 并入 `deployment`），原两个 store 可保留为兼容读取但不再作为派发数据源。

### 3.3 Rock 派发改造（rock-tasks）

7. `rock/packages/rock/rock-tasks/src/orchestration.ts`
   - `tasksAwaitingDispatch`：匹配条件由「`status === 'pending'`」改为「`status === 'pending' && executorId 为空`」——只派发未分配任务，排除「已预分配（pending + executorId 非空）」避免重复派发。
   - `tasksAwaitingLaunch`：匹配条件由「`status === 'in-progress'`」改为「`status ∈ { 'pending', 'in-progress' }` 且 `executorId` 非空」——预分配后的 `pending` 任务也要拉会话。
   - `buildDispatchPrompt(snapshot)`：签名改为接收本地快照；prompt 注入快照 JSON，并指示 assistant「用注入快照 + `task.list` 选 bot，用 `task.update(mode=preassign)` 预分配，不要调 `builtin.agent.bot.list`」。

8. `rock/packages/rock/rock-tasks/src/index.ts`
   - `pollOrchestration()` 派发阶段：`launchAssistantSession('dispatch')` 前读取 `ctx.rockBots.getUnifiedSnapshot()`，传入 `buildDispatchPrompt`。
   - `autoLaunchTaskSession(task)`：对 `status==='pending'`（有 executorId）的任务，`launchSession` 成功后追加调用 `postTaskAction(task.id, task.executorId, 'run')` 置 `in-progress`；`in-progress` 且无活跃会话的任务保持原恢复逻辑。
   - `postTaskAction` 的 action 枚举扩展为 `'run' | 'assign' | 'submit' | 'continue'`，对应 gateway 新端点 `/assign`（手动执行链路如需也用 assign→launch→run，可一并适配）。

9. `rock/packages/rock/rock-tasks/src/index.ts`（派发幂等 + 分派日志）
   - `trackActiveSession`：**不再**在 `turn/end` 释放 `dispatchSessionId`/`verifySessionId` 单飞锁；改为仅在 `session/disposed`（`forgetSession`）释放。
   - `launchAssistantSession`：记录派发/核验会话启动时间戳；`pollOrchestration` 在派发前若 `dispatchSessionId` 已存在则**直接跳过**本轮派发，并在会话启动超过 stale 阈值（如 10 分钟）仍不结束时强制 `clearOrchestrationSession` 兜底。
   - 分派日志：新增结构化分派日志（复用 `@ytpo-ai/rock-log-store` 的 `RotatingJsonlLog`，落 `.rock/dispatch-log.jsonl`，`keyOf` 用 `taskId` 供按任务分页）。每条记录带 `type` 判别 + `timestamp`，任务记录附 `taskNumber`（`TaskSummary.number`，如 `SEAGULL-A0001`）与 `botNo`（bot 工号，如 `B0005`；本地 bot 无工号则缺省/回退 `botId`）。触发条件：**仅当 `tasksAwaitingDispatch` 非空时才有派发日志**；无 pending 任务不拉派发会话、不写日志。
   - `DispatchLogRecord` schema（行内一个 JSON，无换行包裹）：
     ```ts
     type DispatchSkipReason = 'in-flight' | 'no-available-bot' | 'group-blocked' | 'sessions-full' | 'unbound'
     type DispatchLogRecord =
       | { type: 'dispatch.skip';  timestamp: string; sessionId?: string; reason: 'in-flight' | 'stale' }
       | { type: 'dispatch.start'; timestamp: string; sessionId: string; candidateCount: number }
       | { type: 'task.preassign'; timestamp: string; taskId: string; taskNumber: string; botId: string; botNo: string; projectId?: string }
       | { type: 'task.skip';      timestamp: string; taskId: string; taskNumber: string; reason: DispatchSkipReason }
       | { type: 'task.launch';    timestamp: string; taskId: string; taskNumber: string; botId: string; botNo: string; sessionId: string }
       | { type: 'task.run';       timestamp: string; taskId: string; taskNumber: string; botId: string; botNo: string }
       | { type: 'task.error';     timestamp: string; taskId: string; taskNumber: string; botId?: string; botNo?: string; error: string }
     ```

### 3.4 派发 skill 更新

9. `app/data/seed/skills/rock-task-dispatch.md`
   - 工具说明去掉 `builtin.agent.bot.list`；改述为「bot 清单来自派发会话 prompt 注入的本地快照（含绑定与部署）」，`task.list` / `task.show` 仍用。
   - 规则 C 改写：项目任务**仅在存在「同项目 + 已绑定执行器（`tool` 非空）+ `isActive`」的项目专属 bot 时优先它**，否则回退已认领全局 bot；跨项目 bot 排除。
   - 派发动作由 `task.update(mode=assign)` 改为 `task.update(mode=preassign, executorId)`（保持 `pending`）。

### 3.5 文档与登记

10. `docs/requirement/_INDEX.md` 追加 REQ-0272；`docs/plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md` 增补本节内容（enhance）。

### 影响范围

- **后端**：`connectors/gateway`（新增 assign 端点 + service 方法）、`tools/builtin/task-tool-handler`（新增 preassign mode）+ `builtin-tool-definitions`。
- **Rock**：`rock-bot-manager`（统一快照 store + sync + 只读暴露）、`rock-tasks`（派发 prompt 注入 + 派发候选/拉会话阈值 + 会话后 run + 单飞幂等 + 分派日志）。
- **Seed/Skill**：`rock-task-dispatch.md`。
- **数据库**：无 schema 变更。
- **API/工具**：gateway 新增 `POST /gateway/tasks/:id/assign`；`task.update` 新增 `mode=preassign`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0272_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 风险：`.rock/bots.json` 从「仅本地自定义 bot」升级为「统一快照」是数据模型变更，需做一次旧数据迁移（读取旧 `bots.json`/`bindings.json`/`deployments.json` 合并写回新 schema），并保证 Rock 重启幂等。
- `in-progress` 延迟后，`tasksAwaitingLaunch` 覆盖 `pending + executorId`，`tasksAwaitingDispatch` 收紧为 `pending + executorId 空`，二者按 `executorId` 是否为空互斥，避免「任务池未分配」与「已预分配待拉起」混淆。
- 派发单飞锁由「`turn/end` 释放」改为「`session/disposed` 释放 + stale 超时」，是修复现有「多轮派发会话被下一轮重复拉起」的 bug；需同时保留 `session/disposed` 兜底与 stale 超时，避免会话挂死永久阻塞派发。
- 派发仍保留 assistant 语义匹配（规则 B 的能力匹配），只是 bot 候选数据来自本地快照，不再走 `bot.list` MCP。
