# Development: REQ-0256_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0256_DEVELOPMENT |
| 关联 Requirement | [REQ-0256](../requirement/REQ-0256_STATUS_TRANSITION_AUDIT.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [TASK_MANAGEMENT_OPTIMIZATION_PLAN](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d65e279c8ffeYaI1Kk7A2ZVOHp |
| 开发日期 | 2026-12-22 |
| 状态 | 已完成 |

## 2. 实现摘要

状态流转审计四要素 + bot MCP 自报完成：每次状态切换在 `history` 落「触发源(source) + 触发人/bot(actorType+actorId) + 时间(at) + 备注(note)」；`bot-completed` 改为只认执行 bot 经 `task.update(status=bot-completed, note=...)` 自报（note=任务完结证明），移除 `run.complete` 自动流转。

核心改动：`WorkItemHistoryEntry` 扩展 `source`（`human-api`/`bot-mcp`/`system`）、`actorType`（`human`/`bot`/`system`）、`actorId`、`note`（`reason` 保留兼容）；`WorkQueueService` 各动作方法线程化 `audit`/`note`，缺省审计 `human-api`+`human`+触发人；`connector-event.service.ts` 删除 `run.complete → markBotCompleted` 自动流转（仅保留 `completeSession` 收尾）；`task-tool-handler` 接线 `note`（兼容旧 `reason`）并强制 `bot-completed` 非空；执行 bot 角色授权 `builtin.work.task.update`，身份 skill + 回执 skill 增加自报指引。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItemHistoryEntry` 新增 `source`/`actorType`/`actorId`/`note` 字段（`reason` 保留兼容）；导出 `WorkItemHistorySource`/`WorkItemActorType` 类型 |
| `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts` | 新增 `WorkItemAudit` 接口；`CreateWorkItemInput` 增可选 `audit` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `transition()` 及 claim/assign/run/handoff/submit/markBotCompleted/accept/reject/continue/block/unblock/cancel/sweepStalled 线程化 `audit`+`note`；每条 history 落 source/actorType/actorId/note；`markBotCompleted(id, by, note, audit)` 增 note；`sweepStalled` 记 `system` |
| `app/backend/apps/agents/src/modules/connectors/connector-event.service.ts` | 删除 `run.complete` 的 `markBotCompleted` 自动流转（保留 `completeSession` 收尾）；移除 `WorkQueueService` 依赖与 `taskId` 路由参数 |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `update()` 读 `note`（兼容 `reason`）；`status=bot-completed` 强制 note 非空；`applyStatusTransition` 传 note + `bot-mcp` 审计；新增 `botAudit()` |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | `task.update` 参数 `reason` → `note`（`bot-completed` 必填=完结证明），`reason` 保留为废弃别名；debugInput 更新 |

### 配置 / 技能

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/teams/software-team/roles.json` | 三个 executor 角色（全栈/运维/数据分析）tools 增 `builtin.work.task.update` |
| `app/data/seed/skills/rock-task-receipt.md` | 增加「完工自报状态」段：完工后必须调 `task.update(status=bot-completed, note=...)` |
| `app/data/seed/skills/seagull-bot-identity.md` | 增加「执行任务完工后自报」段：经 MCP `task.update(status=bot-completed, note=...)` 自报 |

### 前端

无。

### 数据库 / Schema

`work_items.history[]` 新增 `source`/`actorType`/`actorId`/`note` 字段（`reason` 保留）。

## 4. 验证结果

- [x] 单元测试通过：`work-queue.service.spec.ts` + `task-tool-handler.service.spec.ts` + `connector-event.service.spec.ts` 共 3 套件 / 64 用例全绿（含新增：markBotCompleted note+bot-mcp 审计、accept human-api 审计、bot-completed 无 note 报错、note 兼容 reason、run.complete 不再自动流转）。
- [x] 编译通过：`nest build agents` 无类型错误。
- [x] 既有断言不回归：`reject`/`block` history `.reason` 值不变（写 `note`+`reason` 双字段）；`submit/accept/continue` 的 `$push.history.to === 'bot-1'` 且 `$set` 无 `executorId` 保持。

## 5. 踩坑记录

- `run.complete` 自动流转删除后，旧 bot 未升级 skill 会滞留 `in-progress`，故同步更新 `rock-task-receipt` + `seagull-bot-identity` 两个 skill 的自报指引，并给执行 bot 角色授权 `builtin.work.task.update`。
- `reason` 与 `note` 双写：旧读取方（`reject...reason`/`block...reason` 既有断言与前端展示）仍读 `reason`，故 `transition()` 内 `note` 归一但 `reason` 保留兼容，避免回归。
- `connector-event.service.ts` 移除 `WorkQueueService` 依赖后，需同步删掉构造函数注入与 `routeEvent` 的 `taskId` 形参，避免未使用参数与 DI 报错。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
