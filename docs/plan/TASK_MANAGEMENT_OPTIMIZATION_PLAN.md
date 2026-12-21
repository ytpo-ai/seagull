# Plan: 任务功能优化（任务编号 + 状态流转审计 + 专属助理编排）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0304 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-183bb82d-a2df-40e8-adec-d83a256e5990 |
| 状态 | in-review |
| 优先级 | high |
| 创建日期 | 2026-12-22 |

## 2. 背景

工作队列（work queue）已承载「需求 → 任务 → 派发 → 执行 → 验收」的完整链路，但存在三处影响可追溯性与可靠性的缺陷：

1. **任务无人类可读编号**：任务 `id` 为 `randomUUID()`，人工沟通、汇报、日志检索都不便。
2. **状态流转缺审计**：`history` 只有 `from/to/action/at/reason`，无法区分「谁在哪个通道（人接口 / bot MCP / 系统自动）触发」，也无结构化触发源与触发人 ID。
3. **bot 完成误判**：`bot-completed` 由 `run.complete` 事件自动流转（`connector-event.service.ts`），经常出现 bot 仍在执行、状态已变 bot-completed。
4. **Rock 编排身份污染**：thin-relay「壳」会话以「执行 bot」身份启动（`launchSession` 的 `agentOptions.agentId = 执行 bot`），编排/调度过程污染了执行 bot 的会话；壳与执行身份未解耦。

## 3. 目标

1. 任务增加人类可读编号：`<项目slug>-<1位字母><4位数字>`（字母 A-Z 递增，电子表格式）。
2. 状态流转每次切换都落「触发源 + 触发人/bot ID + 时间 + 备注」四要素审计；`bot-completed` 改为只认执行 bot 调用 MCP 自报（备注=任务完结证明），移除 `run.complete` 自动流转。
3. Rock 端 thin-relay「壳」由「个人专属助理」启动（每员工一名），执行 bot 只在子执行器（Codex/DSH/OpenCode）里执行任务，不再拥有壳会话。

## 4. 执行步骤

1. [ ] REQ-0255：任务编号（后端计数器 + 编号生成 + 前端展示）。
2. [ ] REQ-0256：状态流转审计四要素 + 移除自动 bot-completed + bot 经 MCP 自报（含身份 skill 指引）。
3. [ ] REQ-0257：Rock thin-relay 壳归属个人专属助理，执行身份解耦。

## 5. 文件级实施指导

### 5.1 REQ-0255 任务编号

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/src/shared/schemas/project.schema.ts` | 新增 `taskSeq` 计数器字段（参照已有 `planSeq`/`reqSeq`） | `taskSeq?: number`（默认 0） | 项目文档含 `taskSeq`，可原子自增 |
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | 新增 `number?: string` 字段 + 唯一稀疏索引 | `number?: string` | 任务带 `number`，索引不重复 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `create()` 对 `type==='task'` 原子取号 + 查项目 slug 拼接 `number` | 编号算法见下 | 创建 task 后 `number` 形如 `seagull-A0001` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts`（编号取号） | 复用 `number.reserve` 的计数器模式：经 `InternalApiClient` 调 root projects 计数器端点，新增 `task` kind | `reserveNumber(projectId, { kind:'task' })` | 并发创建不撞号 |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `toSummary()` 补 `number` 字段 | — | `task.show`/`task.create` 返回 `number` |
| `app/frontend/src/pages/WorkQueue.tsx` + `services/workQueueService.ts` | 任务卡片/详情展示 `number`（替代/并列 UUID） | — | 列表与详情可见编号 |

**编号算法（电子表格式，只对 task）**：项目内单调计数器 `n`（1 起）。`letterIndex = floor((n-1)/9999)`，`letter = String.fromCharCode(65 + letterIndex)`；`digits = pad4(((n-1) % 9999) + 1)`。n=1→`A0001`，n=9999→`A9999`，n=10000→`B0001`。`letterIndex > 25`（n > 26×9999=259974）时报错（单项目容量上限）。`number = slug + '-' + letter + digits`（slug 取项目 `slug`，缺省回退 `projectId`）。requirement 不编号。

### 5.2 REQ-0256 状态流转审计 + bot 自报完成

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItemHistoryEntry` 新增 `source`/`actorType`/`actorId`/`note`（保留 `reason` 兼容） | `source: 'human-api'\|'bot-mcp'\|'system'`；`actorType: 'human'\|'bot'\|'system'`；`actorId?: string`；`note?: string` | history 每条含四要素 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `transition()` 及各 action 方法写入审计字段；`markBotCompleted(id, by, note)` 增 `note`；`accept/reject/continue/block` 的 `reason` 归一为 `note` | 各方法签名增加 `source`/`actorType`/`note` 入参 | 每步流转 history 含 source/actor/at/note |
| `app/backend/apps/agents/src/modules/connectors/connector-event.service.ts` | **删除第 145 行** `run.complete → markBotCompleted` 自动流转（保留 `completeSession` 会话收尾） | — | `run.complete` 不再改任务状态 |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `update()` 真正接线 `note`（兼容 `reason`）；`status==='bot-completed'` 时强制 `note` 非空 | `note` 必填校验 | bot-completed 无 note 报错 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | `task.update` 的 `reason` 字段改为/新增 `note`（描述「流转备注，bot-completed 必填=完结证明」） | — | 工具 schema 暴露 `note` |
| 执行 bot 工具授权 | 执行 bot（B0007/B0008 等）挂 `builtin.work.task.update`（`task_write` 权限） | — | 执行 bot 可调 task.update |
| `app/data/seed/skills/rock-task-receipt.md` + `bot-{no}` 身份 skill 文案 | 增加「完工后必须调 `task.update(status=bot-completed, note=完结证明)`」指令（现仅写本地回执文件） | — | bot 完工自报状态 |

### 5.3 REQ-0257 Rock 专属助理编排

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `rock/packages/rock/rock-tasks/src/index.ts` | `launchSession()` 把 `agentOptions.agentId` 从「执行 bot」改为「个人专属助理」（`seagullIdentity.getAssistants()` 取当前员工助理），`model` 换助理的；`sessionId` 前缀换助理 | `agentOptions.agentId = 助理 id` | 壳会话以助理身份启动 |
| 委派层解耦（关键） | 子执行器身份必须仍指向「执行 bot」，**不得**从壳的 `agentId` 继承。落点：`rock/packages/subagent/subagent/src/child-agent.ts`（`parentAgentOptionsForDelegation`/`resolveChildAgentOptions`）+ `tool-subagent`/`subagent-*`，需支持「每次委派显式传执行 bot 身份/绑定」 | 壳身份=助理、执行身份=执行 bot 分离 | 实际 LLM 用量/记忆仍记执行 bot |
| `rock/packages/rock/rock-tasks/src/index.ts` | `registerSession`/事件关联：会话归助理，但任务事件仍需关联 taskId + 执行 bot（配合 REQ-0256 移除 run.complete 自动流转） | 会话-任务-执行 bot 关联契约 | 任务详情仍能查到执行轨迹 |

> ⚠️ REQ-0257 关键风险：当前壳的 `agentId` 同时决定「壳自身 LLM 路由」与「事件归属」；子执行器（codex/dsh/opencode）的 `base_url`（`/v1/bots/{执行bot.no}`）在部署时已按执行 bot 烘焙。开发时需先验证：改壳 `agentId` 后，子执行器的执行身份是否仍为执行 bot；若存在从壳继承 agentId 的路径，需补显式「执行 bot 身份」透传。

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0255 | 任务编号（项目slug + 字母 + 数字） | [链接](../requirement/REQ-0255_TASK_NUMBERING.md) | draft |
| REQ-0256 | 状态流转审计 + bot 自报完成 | [链接](../requirement/REQ-0256_STATUS_TRANSITION_AUDIT.md) | draft |
| REQ-0257 | Rock 专属助理任务编排 | [链接](../requirement/REQ-0257_ROCK_ASSISTANT_ORCHESTRATION.md) | draft |

## 7. 关键影响点

- **后端**：`work-queue`（service/controller/schema/contracts）、`connector-event`、`tools/builtin`（task-tool-handler + catalog）、`shared/project.schema`、`internal-api-client`（编号计数器）。
- **Rock**：`rock-tasks`、委派层（`subagent`/`tool-subagent`/`subagent-*`）、`seagull-identity`（助理取用）。
- **前端**：`WorkQueue.tsx`、`workQueueService.ts`（编号展示）。
- **数据库**：`work_items.number` 字段 + 稀疏唯一索引；`projects.taskSeq` 计数器。
- **API**：`task.create` 返回 `number`；`task.update` 增 `note`；编号取号端点增 `task` kind。
- **文档**：feature `WORK_QUEUE.md`、requirement/development、`ENUMS_AND_STATES.md`（审计字段/状态机）。

## 8. 风险与依赖

- REQ-0257 的「壳/执行身份解耦」是最大技术风险，需开发时先验证子执行器身份继承路径，再决定是否需显式透传「执行 bot 身份」。
- 移除 `run.complete` 自动流转后，旧任务若 bot 未升级身份 skill、不自报，将滞留 `in-progress`；需同步更新执行 bot 身份 skill 与 `rock-task-receipt` 指引。
- `task.update` 目前未挂到执行 bot 默认工具集，需先授权，否则 bot 无法自报完成。
- 编号计数器依赖 root projects 计数器端点（或独立计数器集合），需原子、幂等。

## 9. 备注

- 三个 requirement 各自可独立验收，可并行开发；REQ-0257 依赖 Rock 侧，单独评估。
- `source` 枚举：人接口触发=`human-api`、bot 经 MCP 触发=`bot-mcp`、系统自动（停滞重派等）=`system`。
