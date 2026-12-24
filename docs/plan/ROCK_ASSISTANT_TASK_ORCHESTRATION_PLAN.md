# Plan: Rock 专属助理任务编排（自动派发 + 完工核验 + group 串行）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0306 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) · [CONNECTOR](../feature/CONNECTOR.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-a624c962-1bff-4752-8ff0-5081c0dff521 |
| 状态 | in-review |
| 优先级 | high |
| 创建日期 | 2026-12-24 |

## 2. 背景

工作队列已具备完整状态机（`pending → in-progress → bot-completed → awaiting-review → done`），且 `bot-completed` 已收敛为「执行 bot 经 `task.update(status=bot-completed, note=完结证明)` 自报」（REQ-0256）。但任务「谁来做、何时做、做完算不算数」目前仍依赖人工在 Rock 看板点「执行」/「验收」，缺少自动编排：

1. **待执行任务不会自动派发**：任务池 / 指定负责人的 pending 任务需要人工逐个指派 bot。
2. **bot 完工无人核验**：bot 自报 `bot-completed` 后，直接停在「Bot完成」列，无人判断「是否真如 bot 所言」再提交验收。
3. **同一组任务的多个条目会并发执行**：没有串行约束，可能冲突（改同一批文件/同一分支）。

本 plan 由**专属助理（human-exclusive-assistant）**承担编排职能：每个 Rock 定时轮询自己可见的待执行/待核验任务，有则拉起**专属助理会话**，由助理按规则自动派发、核验完工、串行调度。

## 3. 目标

1. **自动派发**：待执行（pending）任务由专属助理自动指派到合适的 bot，并自动拉起执行会话；每 bot 同时最多 3 个会话。
2. **完工核验**：bot 自报 `bot-completed` 后，专属助理核验任务是否真完成——真完成提交验收（→awaiting-review），未完成打回重做（→in-progress）。
3. **group 串行**：同一 `groupSlug` 的多个任务逐一处理，不并发，避免冲突。

## 4. 执行步骤

1. [x] 云端支撑：专属助理角色补 `bot.list` + `project.show`；`agent.bot.list` 返回 bot 能力 + 已认领 + 活跃会话数；新增 `builtin.work.project.show`（项目基础信息 + members + bot 列表，辅助创建任务/指定负责人）；`task.update` 加 `mode`（区分 `edit`/`assign`/`transition`/`reprocess`）。
2. [x] Rock 编排轮询器：定时（默认 60s，可配）查可见任务的 `pending`（待执行）/ `bot-completed`（待核验）。
3. [x] 拉起专属助理会话（复用 `assistant` preset + `launchAssistant` 模式），注入编排 skill，单飞防重复。
4. [x] 自动派发：专属助理按规则 A/B/C + 会话≤3 + group 串行选 bot → `task.update(mode=assign, executorId=...)` 指派 → Rock 自动拉起执行会话。
5. [x] 完工核验：专属助理读完结证明 + 工作记录判定 → `task.update(mode=transition, status=awaiting-review)` 或 `task.update(mode=reprocess)` 打回。
6. [x] group 串行：同 `groupSlug` 仅 1 个任务 `in-progress`，其余在前序终态后逐个派发。

## 5. 文件级实施指导

### 5.1 编排规则（业务语义，写入编排 skill）

**规则 A（已指定 bot）**：任务 `executorId` 已填 → 校验该 bot 已认领 + active，通过则直接派发（`pending → in-progress`）；不通过则拒绝并标记待人工。

**规则 B（指定负责人、未指定 bot）**：`assignee` 已填、`executorId` 空 → 候选 = 已认领 + active + 有执行绑定的 bot，由专属助理按「任务内容 ↔ bot 能力」语义匹配选定。

**规则 C（项目任务优先项目专属 bot）**：任务有 `projectId` → 优先 `projectId` 一致的项目专属 bot，其次全局 bot；排除「绑到其它项目」的 bot。

**会话数 ≤3**：统计该 bot 的 `connector_session` 中 `scenario=task-execution && status=active` 的会话数，满 3 的 bot 不派发。

**group 串行**：任务有 `groupSlug` 且同 `groupSlug` 已有 `in-progress` 任务 → 本任务挂起（本轮不派发）。开发任务建 task 时把 `planNo`（如 `PLAN-0306`）填入 `groupSlug`。

### 5.2 Rock 侧（核心）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `rock/packages/rock/rock-tasks/src/index.ts` | 新增编排轮询器 `setInterval`（`Config.orchestrationIntervalMs` 默认 60000）扫描 `pending`/`bot-completed`；`launchOrchestration()` 复用 `assistant` preset 拉起专属助理会话（会话 id 前缀 `assistant-orchestration-`，避免与 runner-detect 混淆）；执行会话自动拉起：`in-progress` 且无活跃会话 → `launchSession`；单飞（有编排会话在跑则跳过） | `Config.orchestrationIntervalMs?: number` | 有 pending 任务时自动拉起专属助理会话并完成指派 |
| `rock/packages/rock/rock-tasks/src/tasks.ts`（或新 `orchestration.ts`） | 编排 prompt 构造：拼入待执行/待核验任务清单 + 可选 bot 清单（能力/认领/负载） | prompt 文本 | prompt 含完整编排上下文 |
| `app/data/seed/skills/rock-task-orchestration.md`（新增 seed skill） | 专属助理编排/核验指令：规则 A/B/C、会话≤3、group 串行、完工核验步骤；`builtinForAllBots` 不设、`deployToExecutor` 不设，仅绑定专属助理角色 | frontmatter（name/description/tags） | 助理按 skill 正确编排 |
| `rock/packages/rock/rock-tasks/src/client/`（可选） | 面板展示编排运行状态（最近一次编排时间/结果） | — | 可观测 |

### 5.3 云端侧（支撑）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/data/seed/teams/base/roles.json` | `role-human-exclusive-assistant.tools` 补 `builtin.agent.bot.list`（+ 可选 `builtin.agent.bot.show`） | tools 数组追加 | 专属助理可读 bot 清单 |
| `app/backend/apps/agents/src/modules/tools/builtin/agent-tool-handler.service.ts` | `list` 返回补 `claimed`（seat_claims 判定）+ `activeSessions`（connector_session 活跃任务会话数）；已有 `capabilities`/`projectId` | 每 bot 条目新增 `claimed: boolean`、`activeSessions: number` | bot 清单含认领 + 负载 |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `update` 增加 `mode` 参数区分操作类型：`edit`（元信息，默认）/ `assign`（`executorId` + →in-progress）/ `transition`（`status` 流转）/ `reprocess`（bot-completed → in-progress 保留原 bot）；`executorId` 成为 `assign` 的一等参数 | `mode: 'edit'|'assign'|'transition'|'reprocess'`；`executorId?: string` | 助理可把任务指派到指定 bot、可打回重做 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `run`/新增 `assignTask` 增硬约束校验（已认领 + 项目归属 + 会话≤3 + group 串行）；新增 `reprocess`（bot-completed → in-progress，保留 executor） | 校验失败抛 `ConflictException`/`ForbiddenException` | 违规指派被拒；打回保留原 bot |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` + `builtin-tool-definitions.ts` | `task.update` schema 增加 `mode` + `executorId`（**不新增工具**，统一在 `builtin.work.task.update`） | `mode`/`executorId` 入参 | 工具 schema 暴露新参数 |
| `app/backend/apps/agents/src/modules/tools/builtin/project-tool-handler.service.ts`（新增） | `show(projectId)`：查项目基础信息（`InternalApiClient.getProject` → name/slug/description/memberIds/adminIds）→ 成员姓名解析（Employee model）→ 项目专属 bot 清单（Agent model：`isActive=true` 且 `projectId = 该项目`，带 capabilities/no/name） | 返回 `{ id, name, slug, description, members: [{employeeId,name,isAdmin}], bots: [{id,no,name,capabilities,projectId}] }` | 一次调用拿到项目 + 成员 + 项目专属 bot |
| `app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts` | 补 `getProject(projectId)` → `GET /projects/:id`（返回 ProjectResponse 含 adminIds/memberIds） | `getProject(projectId): Promise<ProjectResponse>` | 项目信息可拉取 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-definitions.ts` | 加 `TOOL_ID__PROJECT_SHOW = 'builtin.work.project.show'` | 常量 | — |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | 注册 `builtin.work.project.show`（category `Task Management`，`requiredPermissions: task_read`，schema `required:['projectId']`） | schema | 工具可被调用 |
| `app/backend/apps/agents/src/modules/tools/builtin/index.ts` + `tool.module.ts` + `tool-execution-dispatcher.service.ts` | 导出/注册 `ProjectToolHandler`，dispatcher 加 `TOOL_ID__PROJECT_SHOW` 路由 | — | handler 可路由 |
| `app/data/seed/teams/base/roles.json` | 专属助理 + 管理 bot（HR/系统/软研 leader）`tools` 补 `builtin.work.project.show` | tools 数组追加 | 相关 bot 可查项目上下文 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0260 | Rock 专属助理自动派发（规则 A/B/C + 会话≤3 + group 串行 + 自动拉起执行会话） | [链接](../requirement/REQ-0260_ROCK_ASSISTANT_AUTO_DISPATCH.md) | done |
| REQ-0261 | 完工核验（bot-completed → 专属助理核验 → 提交验收 / 打回重做） | [链接](../requirement/REQ-0261_TASK_COMPLETION_VERIFY.md) | done |
| REQ-0262 | `builtin.work.project.show` 工具（项目基础信息 + members + bot 列表，辅助创建任务） | [链接](../requirement/REQ-0262_PROJECT_SHOW_TOOL.md) | done |

## 7. 关键影响点

- **Rock**：`rock-tasks`（编排轮询器 + 自动拉起执行会话 + 编排 prompt）。
- **云端**：`tools/builtin`（task-tool-handler + agent-tool-handler + catalog/definitions）、`work-queue`（硬约束校验 + reprocess）、`roles.json`（专属助理工具补齐）。
- **Seed**：新增 `rock-task-orchestration` skill（专属助理编排/核验指令）。
- **数据库**：`work_items` 新增 `groupSlug` 字段 + `{ groupSlug, status }` 索引（串行分组）；复用 `connector_session` 计会话、`seat_claims` 判认领。
- **API/工具**：`agent.bot.list` 增 `claimed`/`activeSessions`；`task.update` 增 `mode`/`executorId`；新增 `builtin.work.project.show`。

## 8. 风险与依赖

- **会话≤3 计数源**：以云端 `connector_session`（Rock `registerSession` 注册）为权威；需保证指派与注册时序一致，可接受极小竞态窗口（超发概率低，且派发前校验）。
- **自动拉起边界**：只自动拉起「编排范围内」的任务（专属助理派发的 + 该员工已认领 bot 的），不改人类手动「执行」的既有流程。
- **纯 LLM 匹配的兜底**：能力匹配由专属助理 LLM 判断，但硬约束（认领/项目/会话/串行）在 `assign`/`run` 后端强制校验，选错会被拒绝而非静默放行。
- **专属助理工具范围**：补 `bot.list` 后需确认 MCP 工具鉴权对专属助理放行（沿用现有 bot 工具鉴权链路）。
- **复用 `launchAssistant` 模式**：会话 id 前缀与 `rock-tool-inventory`（`runner-detect-`）区分，避免污染会话列表；编排会话建议复用一次性会话或单飞。

## 9. 备注

- 三个 requirement 可独立验收；REQ-0260 落地「编排轮询器 + 拉起专属助理会话」基础设施，REQ-0261 复用；REQ-0262（project.show）独立交付，同时服务「创建任务 / 编排选人」两类场景。
- 统一 `task.update` + `mode`，不新增 `task.dispatch` 工具（用户确认）。
- `project.show` 聚焦「项目信息 + 成员 + 项目专属 bot」；bot 的 `claimed`/`activeSessions` 由 `agent.bot.list`（REQ-0260）提供，两者配合使用。
