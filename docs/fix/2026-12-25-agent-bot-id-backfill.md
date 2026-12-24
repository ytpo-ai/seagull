# Fix: agent_bots 缺独立 id 导致 Rock 专属助理自动派发失败

## 1. 基本信息

- 标题：agent_bots 缺独立 id 导致 Rock 专属助理自动派发失败（_id → id 全量切换）
- 日期：2026-12-25
- 负责人：lead
- 关联 Plan：[PLAN-0299 数据模型独立 id 字段统一](../plan/DATA_MODEL_ID_UNIFICATION_PLAN.md)
- 关联 Requirement：[REQ-0260 Rock 专属助理自动派发](../requirement/REQ-0260_ROCK_ASSISTANT_AUTO_DISPATCH.md)
- 所属 Feature：[WORK_QUEUE](../feature/WORK_QUEUE.md) · [CONNECTOR](../feature/CONNECTOR.md)
- 所属项目：Seagull
- 内部编号：`2026-12-25-agent-bot-id-backfill`（文件名即标识）
- Agent Name：dsh
- Agent Session：session-a239b141-ff4b-4f0a-8dc4-7142678c1247
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：Rock 专属助理编排会话（`assistant-orchestration-e90c15fe-2757-4087-a32d-56bf9cd0785b`）拉起到 pending 任务后，调用 `builtin.work.task.update { taskId, mode:"assign", executorId }` 指派任务，全部被后端拒绝，汇总为「已派发 0 个（后端校验失败）」。编排会话本身自诊断出根因：`Bot '6b292853173ace277ba8f4ef' not found`。
- 触发条件：存在 pending 任务且开启自动派发（`autoAssignEnabled`），编排助理选定任一执行 bot 后指派。
- 影响范围：Rock 专属助理自动派发完全不可用；手动派发（`runTask`）与执行会话自动拉起同样受影响。
- 严重程度：高

## 3. 根因分析

- 直接原因：`work-queue.service.ts` 的 `assertAssignable()` 用 `agentModel.findOne({ id: executorId })` 按业务 `id` 字段查执行 bot，但 `agent_bots` 集合的 bot 文档**没有 `id` 字段**（身份是 Mongo `_id` + 工号 `no`），查询永远落空 → 抛 `ForbiddenException("Bot ... not found")`。
- 深层原因：PLAN-0299（REQ-0234/0235/0236）把 23 个 Mongoose 模型切到独立 `id`，但**漏掉了 `agent_bots` 本身**——`agent.schema.ts` 的 `id` 一直是 `@Prop() id?: string`（可选、无 default），`createAgent` / `team-seed-loader` 创建时都没写 `id`。同时 `agent-tool-handler.service.ts` 的 `getAgentsMcpList` 用 `id: plain.id || plain._id` 把 Mongo `_id` 当作 `id` 返回给编排助理，于是 `executorId` 传的是 ObjectId 字符串，与 `id` 字段查询不匹配。
- 相关模块/文件：
  - `app/backend/apps/agents/src/schemas/agent.schema.ts`（`id` 缺 default/unique）
  - `app/backend/apps/agents/src/modules/tools/builtin/agent-tool-handler.service.ts`（bot.list 用 `_id` 兜底）
  - `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts`（`assertAssignable` 按 `id` 查询）
  - `app/backend/scripts/bootstrap/team-seed-loader.ts` / `bootstrap-steps.ts`（seed 不写 `id`）

## 4. 修复动作

- 修复方案：补齐 agent 域的独立业务主键 `id`（UUID），并把引用 agent 身份的字段由 `_id` 统一切换为 `id`（DATA_DEFINITION §1）。
- 代码改动点：
  - `agent.schema.ts`：`id` 改为 `@Prop({ required: true, unique: true, default: () => uuidv4() }) id: string`。
  - `team-seed-loader.ts`：seed bot 写 `id`（存量缺 id 回填、已有保持，幂等）。
  - `bootstrap-steps.ts`：`bindExclusiveAssistantToAdmin` 读 `assistantBot.id`（缺省兜底 `_id`）。
  - `agent-tool-handler.service.ts`：`getAgentsMcpList` 去掉 `_id` 兜底，只返回 `id`。
  - 新增迁移脚本 `scripts/migrate/backfill-agent-bot-id.ts` + `package.json` 脚本 `migrate:agent-bot-id`。
- 兼容性处理：
  - 迁移脚本对 `agent_bots` 回填 `id`（13 个），并把 16 个集合的引用字段（`seat_claims.agentBotId`、`work_items.executorId` + `history[].from/to/actorId`、`connector_sessions.agentId`、`u_employees.exclusiveAssistantAgentId/aiProxyAgentId`、`inner_messages.senderAgentId/receiverAgentId`、`agent_sessions.ownerId`、`agent_tool_executions.agentId`、`agent_usage_daily_snapshots.agentId`、`agent_memos.agentId`、`connector_events.agentId`、`agent_action_logs.agentId`、`agent_messages.agentId`、`llm_logs.agentId/agentBotId`、`bot_checkins.agentId`、`operation_logs.assistantAgentId`、`employee_onboarding.assistantAgentId`）由 `_id → id` 全量切换（14252 顶层 + 113 嵌套，共 14365 处）。
  - 迁移只替换「恰好等于某个 agent `_id`」的值，员工 id / 会话 id 等不受影响；幂等可重跑。

## 5. 验证结果

- 验证步骤：
  1. 迁移 dry-run 核对计数（13 bot 回填、各集合引用数与 DB 扫描一致）。
  2. 实跑迁移后复查：`agent_bots` 13 个全部有 `id`，无残留 `_id` 引用。
  3. 模拟 `assertAssignable` 查询：`agentModel.findOne({ id })` 命中、`seat_claims.agentBotId` 命中、活跃会话 <3、项目归属匹配。
- 验证结论：通过
- 测试与检查：
  - 单测：`agent-tool-handler.service.spec.ts`、`work-queue.service.spec.ts`、`agent.service.spec.ts` 共 71 用例全绿。
  - TypeCheck：改动文件无新增错误（仅存既有 `mcp-client.controller.ts` TS4053，与本次无关）。

## 6. 风险与后续

- 已知风险：迁移后 Rock 本地 `seagull-identity` 缓存（`workspace/.rock/` 下 claims/bindings 等）仍持有旧 `_id`，会在下次 claim/assistant 同步时自愈；若在迁移瞬间有正在上报的事件，可能短暂归属校验失败（gateway-reporter 缓冲会重试）。
- 后续优化：逐步收敛剩余 `$or: [{_id}, {id}]` 过渡查询为 `id`-only；把 `agent_bots` 补入 DATA_DEFINITION 检查清单，避免再次遗漏。
- 是否需要补充功能文档/API文档：否（数据层修复，接口契约不变）。
