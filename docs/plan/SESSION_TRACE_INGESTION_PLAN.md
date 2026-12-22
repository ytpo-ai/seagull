# Plan: Agent Session 轨迹数据一步到位入库

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0296 |
| 所属 Feature | [agent/runtime](../feature/AGENT_RUNTIME.md) + [connector](../feature/CONNECTOR.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-428fb11d-ec41-4d69-bc32-e6f9a4292181 |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-12-13 |

## 2. 背景

agent bot 在 Seagull 详情页的 Session 视图里，消息轨迹严重失真：绝大多数 assistant 消息内容为空、工具调用与工具结果完全缺失、用户消息抓错、系统提示词缺失。对比 Rock 端（DSH）的真实会话事件流（92 条事件：system/user/assistant/tool/step/turn），Seagull 只落下了 12 条「user + assistant 文本」，且 5~11 条为空。

根因不是单点 bug，而是**三条写入链路的职责边界与数据模型不一致**：

1. Seagull 已有 `agent_runs + agent_messages + agent_parts` 这套「run → step → tool part」的完整轨迹模型（native runtime 在用）；
2. 但 bot 经 Rock 执行时，实际走的是「LLM Proxy 直通」和「gateway-reporter 上报」两条旁路，它们**没有按这套模型落库**（LLM Proxy 只写扁平 user/assistant 文本；gateway-reporter 的事件因 session 未预注册而被云端整批拒收）。

本 plan 目标：**一步到位地把 agent session 轨迹数据按 DSH 的 turn/step/tool 形态完整、一致地落库**，让 Seagull 的 Session 视图能像 DSH 一样按「第几轮 / 多少步 / 工具调用」查看轨迹与统计。

## 3. 现状：数据存储模型与写入时机

### 3.1 集合总览与职责

| 集合 | 一句话职责 | 谁写 |
|---|---|---|
| `agent_sessions` | 会话主表（一条会话一行） | runtime / llm-proxy |
| `agent_messages` | 会话内消息（user/system/assistant/tool） | runtime / llm-proxy / connector-event |
| `agent_parts` | 消息内的细分片段（text/reasoning/tool_call/tool_result/step 标记） | runtime（**当前仅 runtime**） |
| `agent_runs` | 一次执行 run（任务/编排粒度，含 currentStep） | runtime |
| `connector_sessions` | 外部连接器「以某 bot 执行」的绑定会话（Rock 认领校验主键） | connector-session |
| `connector_events` | 外部连接器上报的**原始事件**（幂等、可回放） | connector-event |
| `agent_action_logs` | 工具调用/行为日志（tool.call/result、run.completed） | connector-event |
| `llm_logs` | LLM 调用观测日志（协议/模型/usage/cost/溯源） | llm-proxy |

### 3.2 各集合字段差异（数据上的区别）

**`agent_sessions`（会话主表，与「连接会话」不是一回事）**

- 主键 `id`（业务会话 id，非 Mongo `_id`）。
- `sessionType` ∈ meeting/task/plan/chat；`ownerType` ∈ agent/employee/system；`ownerId` = bot/员工/系统 id。
- 聚合字段：`runIds[]`、`memoIds[]`、`messageIds[]`（会话 → 消息的外键数组）、`totalTokens`、`totalCost`、`lastActiveAt`。
- 上下文：`planContext`（plan/task 关联）、`meetingContext`、`domainContext`、`collaborationContext`、`runSummaries[]`、`memoSnapshot`、`initialSystemMessages[]`。
- `metadata.source` 标识来源（`llm-proxy` / `runtime` 等），用于 Session 列表「仅看 LLM Proxy」过滤。

**`agent_messages`（消息表）**

- `id`、`runId`、`agentId`、`sessionId?`、`taskId?`、`parentMessageId?`（用于前端把同一轮的 assistant/tool 消息分组）。
- `role` ∈ system/user/assistant/tool。
- `sequence`（run 内步序）、`stepIndex?`（步号）、`content`、`status`、`metadata`。
- `modelID`/`providerID`/`finish`（stop/tool-calls/error/...）/`tokens`（input/output/reasoning/cacheRead/cacheWrite/total）/`cost`。

**`agent_parts`（消息片段表，轨迹细粒度的关键）**

- `id`、`runId`、`messageId`（挂到某条消息）、`sequence`（消息内片段顺序）。
- `type` ∈ `text` / `reasoning` / `tool_call` / `tool_result` / `system_event` / `step_start` / `step_finish`。
- `toolId?`/`toolCallId?`/`input?`/`output?`/`content?`/`error?`/`startedAt`/`endedAt`。
- 这套 type 已经覆盖了「DSH 轨迹」所需的 step 标记 + 工具调用/结果 + 推理/正文，是**目标形态的现成载体**。

**`agent_runs`（执行 run 表）**

- 一次任务/编排执行的 run：`id`、`agentId`、`taskId?`、`sessionId?`、`taskTitle/taskDescription`、`currentStep`、`status`、`startedAt/finishedAt`、`score`、`sync`。
- 是 native runtime 的「run 生命周期 + 步计数」载体。

**`connector_sessions`（连接会话表，与 `agent_sessions` 分离）**

- 主键 `sessionId`（= Rock/DSH 的会话 id，**不一定等于** `agent_sessions.id`）。
- `agentId`、`taskId?`、`connectorClientId?`、`employeeId?`、`connectorType`、`scenario`（如 `task-execution`）、`contextLayers[]`、`idempotencyKey?`、`status`（active/completed）。
- 定位：**「外部执行器会话」的认领校验主键**，不是消息展示主表。

**`connector_events`（连接事件表，原始事件流）**

- `eventId`（幂等唯一）、`sessionId`、`agentId`、`taskId?`、`type`（`tool.call`/`tool.result`/`llm.usage`/`session.*`/`step.*`/...）、`timestamp`、`payload`、`employeeId?`/`connectorClientId?`/`relayed`、`status`（stored/routed）。
- 定位：**原始事件账本**，供路由 + 幂等 + 回放。当前「去向路由」只把 `tool.*` → action-logs、`llm.usage` → assistant 消息，其余只存不路由。

### 3.3 各集合写入时机（谁在什么时候写）

**A. Native runtime 链路（Seagull 自建执行，写完整轨迹）**

- 启动 run：`runtime-persistence.createRun` → `agent_runs`。
- 步推进：`incrementRunStep` → `agent_runs.currentStep`。
- 写消息：`createMessage` / `bulkCreateMessageWithParts` → `agent_messages`；`appendMessageIdToSession` → `agent_sessions.messageIds`。
- 写片段：`createPart`（type `step_start`/`text`/`reasoning`/`tool_call`/`tool_result`/`step_finish`）→ `agent_parts`。
- 写系统消息：`appendSystemMessagesToSession` → `agent_messages`(role=system)。
- 会话确保：`ensureSession` / `getOrCreateMeetingSession` / `getOrCreateTaskSession` / `getOrCreatePlanSession` → `agent_sessions`。
- **结论：native runtime 已经按「run→message(sequence)→part(tool_call/tool_result/step_*)」落库，是唯一完整实现轨迹的一方。**

**B. LLM Proxy 直通链路（bot 经 Rock 中继的 LLM 调用，只写扁平文本）**

- `beginPassthroughTurn`（llm-proxy）：`ensureProxySession` → `agent_sessions`（`sessionType=chat`, `metadata.source=llm-proxy`）；标题取**第一条** user（`passthroughUserContent`），正文在 relay 路径取**末条** user（`relayNewUserContent`，见 §11）。
- `recordPassthroughResult`（llm-proxy）：每条 LLM 响应写一条 `assistant` 消息（`assistantTextFromRaw` 只取正文，`sequence` 恒 0）；写 `llm_logs`。
- **不写** `agent_runs`、**不写** `agent_parts`、**不写** `stepIndex`、**不写** 工具调用/结果、**不写** 系统消息、user 抓错（取到 `<system-reminder>` runtime-context）。

**C. Connector-event 上报链路（Rock gateway-reporter，整批被拒）**

- Rock `gateway-reporter` 订阅 `session/event` → `m3.ts` 映射 → `POST /v1/connectors/report`（批量）。
- 云端 `connector-gateway.report`：`findSession(event.sessionId)` 查 `connector_sessions`，**找不到即 reject**；找到后 `seatClaim.assertClaimedBy` 认领校验 → `connector-event.ingest`。
- `connector-event.ingest`：`tryStoreEvent` → `connector_events`（幂等）；`routeEvent` 路由：`tool.call/result` → `agent_action_logs`、`llm.usage` → `agent_messages`(assistant, 已修复会带 content)、`run.complete` → 冲刷 + 可选 `completeSession`/`markBotCompleted`。
- **关键：`connector_sessions` 只有 `registerSession`（task-execution 场景，Rock 拉起任务时）才写入；chat/专属助理直连会话从未注册 → gateway-reporter 事件整批 `rejected`。**

### 3.4 为什么数据丢（根因映射）

| 缺失 | 根因 |
|---|---|
| 22 工具调用 + 22 工具结果 | 链路 C 整批被拒（session 未注册 `connector_sessions`）；即使不被拒也只落 action-logs，不进 Session 消息视图 |
| 系统消息 | 链路 B/C 都不落 system；只有 native runtime 落 |
| 真实 user 任务 | 链路 B 正文取末条 user（`relayNewUserContent`，取到 `<system-reminder>`/工具结果；标题取首条 `passthroughUserContent`），详见 §11 |
| assistant 思考/工具调用块、空轮 | 链路 B `assistantTextFromRaw` 只取 `text_delta`（PLAN-0296 前的 fix 已部分回填，仍缺 tool_call/tool_result part） |
| 第几轮/多少步 | 链路 B/C 不写 `turn`/`stepIndex`/`sequence`（恒 0） |

## 4. 目标数据模型（对齐 DSH 的 turn/step/tool 形态）

### 4.1 DSH 会话事件层级

```
session（= agent_sessions 一条）
├── system/message          → 系统提示词
├── user/message            → 用户消息（真实任务 / runtime-context 快照）
├── turn/start ── ... ── turn/end     → 第 N 轮（一次用户输入 → 完成）
│     ├── step/start                   → 第 K 步（一次模型调用）
│     │     ├── assistant/message      → 助手消息（text / reasoning / tool-call 块）
│     │     ├── tool/call              → 工具调用（name + arguments）
│     │     └── tool/result            → 工具结果（text / isError）
│     └── step/end
└── session/title
```

- `turn` = 轮（第几轮）；`step` = 步（一轮内第几步）；`tool/call`+`tool/result` = 工具往返。
- 事件自带 `turn` / `step` 数字（`assistant/message`、`tool/call`、`tool/result` 的 `data.turn`/`data.step`）。

### 4.2 目标映射：DSH 事件 → Seagull 集合

| DSH 事件 | Seagull 落点 |
|---|---|
| `session` | `agent_sessions`（一条；`metadata.source=connector-event`） |
| `system/message` | `agent_messages`（role=system, content=系统提示词） |
| `user/message` | `agent_messages`（role=user, content=真实任务 / runtime-context） |
| `turn/start` / `turn/end` | `agent_messages` 新增 `turn` 字段（或用 `agent_parts` type `step_start/step_finish` 语义扩展为 turn 标记） |
| `step/start` / `step/end` | `agent_parts`（type `step_start`/`step_finish`）或 `agent_messages.stepIndex` |
| `assistant/message` | `agent_messages`（role=assistant, content=正文, `metadata.reasoning`, `stepIndex`, `turn`, `tokens`, `finish`）+ `agent_parts`（`text`/`reasoning`/`tool_call`） |
| `tool/call` | `agent_parts`（type `tool_call`, input=args, toolId/name） |
| `tool/result` | `agent_parts`（type `tool_result`, output/content, isError→status/error）或 `agent_messages`(role=tool) |
| `session/title` | `agent_sessions.title` |

### 4.3 目标查询形态（前端可据此做「轨迹 + 统计」）

- **轨迹**：`agent_messages` 按 `turn`（第几轮）+ `stepIndex`（第几步）排序，`agent_parts` 按 `sequence` 展开 → 得到「第 N 轮第 K 步：思考…→ 调用工具 bash(…) → 结果… → 正文…」。
- **统计**：按 `turn` 聚合「轮数」；按 `agent_messages.stepIndex` 聚合「步数」；按 `agent_parts.type=tool_call` 聚合「工具调用次数」；`agent_messages.tokens`/`cost` 聚合 token/成本。
- **一致性目标**：`agent_sessions` 一条 == DSH 一个 session；消息/part 数量与 DSH 事件一一对应，不再丢工具/系统/真实 user。

### 4.4 关键设计决策（一步到位，二选一权威）

1. **以 `connector_events`（gateway-reporter）为权威轨迹源**：它拥有 DSH 全量事件（含工具/系统/user/turn/step）。
2. **`connector_events` 全量重建成 `agent_sessions + agent_messages + agent_parts`**，不再只路由 `tool.*→action-logs`、`llm.usage→assistant`。
3. **LLM Proxy 直通不再重复写消息**（只回 usage/cost/llm_logs），避免与 connector-event 双写 assistant/user 冲突；或保留 `metadata.source` 供去重，由重建逻辑按 `eventId` 幂等合并。
4. **chat 会话也要有 `connector_sessions` 注册**（或 `report()` 找不到时自动按 `agent_sessions.id` 建 `connector_sessions`），否则 gateway-reporter 事件仍会被拒。

## 5. 执行步骤（文件级实施指导）

> development 在独立 session 执行，本表为唯一上下文。逐文件改动如下。

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `rock/packages/rock/gateway-reporter/src/m3.ts` | 补齐事件映射：`system/message`→`system.message`、`user/message`→`user.message`（带 `text`/`form`）、`assistant/message`→`assistant.message`（带 `turn`/`step`/`content`/`reasoning`/`toolCalls`/`usage`）、`tool/call`→`tool.call`（带 `turn`/`step`/`name`/`arguments`）、`tool/result`→`tool.result`（带 `turn`/`step`/`content`/`isError`）、`step/start|end`→`step.start|complete`（带 `turn`/`step`）、`turn/start|end`→`turn.start|complete` | `M3Event.payload` 统一带 `{ turn, step }`；正文用 `text`、思考用 `reasoning`、工具调用数组 `toolCalls` | `m3.spec` 断言每种事件 type + payload 字段齐全 |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `report()` 的 `findSession` 找不到时：按 `event.sessionId` 自动 `ensureSession`（`connector_sessions` 或直接回退 `agent_sessions`）再路由，避免 chat 会话事件被拒 | 新增 `ensureSessionForReport(sessionId, agentIdFromEvent)` | 造一条未注册 session 的 report，事件被 accepted 而非 rejected |
| `app/backend/apps/agents/src/modules/connectors/connector-event.service.ts` | `routeEvent` 全量路由：`system.message`/`user.message`/`assistant.message`/`tool.call`/`tool.result`/`step.*`/`turn.*` → 重建 `agent_messages` + `agent_parts`（不再只 tool→action-log、llm.usage→assistant） | 新增 `routeSessionEvent` 内部方法；重建按 `eventId` 幂等；`tool.call/result` 写 `agent_parts`(type tool_call/tool_result) 并仍写 action-logs | 单测：一条完整 DSH 事件流 → 生成的 messages/parts 与事件一一对应 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | 直通改为「只回 usage/cost/llm_logs，不再落 user/assistant 消息」；或保留但加 `metadata.source=llm-proxy` + `metadata.eventId` 供重建去重 | 移除/降级 `beginPassthroughTurn` 的 user 落库与 `recordPassthroughResult` 的 assistant 落库（保留 llm_logs） | 直通后 `agent_messages` 不再出现 llm-proxy 重复行 |
| `app/backend/apps/agents/src/schemas/agent-message.schema.ts` | 新增 `turn?: number`（第几轮）；`stepIndex` 已有；确保 `sequence` 会话内单调 | `turn`/`stepIndex` 用于前端分组 | 读回消息含 `turn`/`stepIndex` |
| `app/backend/apps/agents/src/schemas/agent-part.schema.ts` | 复用现有 `type` 枚举（text/reasoning/tool_call/tool_result/step_start/step_finish）；如需 turn 标记可加 `turn?: number` | part 与 message 通过 `messageId` 关联 | 读回 part 含 `type`/`turn`/`toolCallId` |
| `app/backend/apps/agents/src/modules/runtime/runtime-persistence.service.ts` | `getSessionDetailById` 已读 messages+parts；扩展按 `turn`/`stepIndex` 排序返回，供前端轨迹视图 | 返回体保持 `messages`+`parts`，消息/part 带 `turn`/`stepIndex`/`sequence` | Session 详情返回轨迹可排序 |
| `app/frontend/src/components/agent-detail/SessionDrawer.tsx`（+ `useSessionState.ts`） | 按 `turn`/`stepIndex`/`parts` 分组渲染「第 N 轮 · 第 K 步 · 工具调用」；空内容回退展示 reasoning/tool_call 摘要 | 复用 `getSessionMessageText`/`getSessionPartText` | 手动看一个 session，工具调用/结果可见 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0225 | Agent Session 轨迹一步到位入库（connector-event 全量重建 + LLM Proxy 去重 + chat 会话注册 + turn/step 字段 + 前端轨迹视图） | [链接](../requirement/REQ-0225_SESSION_TRACE_INGESTION.md) | done |
| REQ-0226 | cloud-llm-adapter 会话内容完整收集（gateway-reporter 上报 agentBotId，路径①事件归属正确、不再整批拒收） | [链接](../requirement/REQ-0226_CLOUD_LLM_ADAPTER_SESSION_CONTENT.md) | done |
| REQ-0227 | 执行器 sessionId 缺失时 relay 指纹补全（首条消息 hash + 首条工具调用 hash + 水位判定，id `rock-relay-{UUID}`） | [链接](../requirement/REQ-0227_RELAY_SESSION_FINGERPRINT.md) | done |
| REQ-0228 | relay 路径会话轨迹重建（外部执行器 LLM 调用在 seagull 后端重建 user/assistant 消息轨迹） | [链接](../requirement/REQ-0228_RELAY_LLM_SESSION_TRACE.md) | done |
| REQ-0229 | relay 路径 user 轨迹重建缺陷修复（跳过 runtime-context 快照/tool_result，只识别真实 user；tool_result 落 agent_parts） | [链接](../requirement/REQ-0229_RELAY_USER_TURN_RECONSTRUCTION_FIX.md) | done |
| REQ-0232 | relay 路径轨迹数据修复（step号递增/回复不回退/计时补全 + 前端派生防御） | [链接](../requirement/REQ-0232_AGENT_SESSION_DETAIL_TRACE_FIX.md) | draft |

## 7. 关键影响点

- **后端**：`connector-event.service`（路由重构）、`connector-gateway.service`（session 兜底）、`llm-proxy.service`（去重/降级）、`agent-message/part.schema`（turn 字段）。
- **前端**：Session 抽屉轨迹渲染。
- **数据/兼容**：`connector_events` 已是原始账本，重建幂等；存量 `llm-proxy` 消息与历史空消息不回扫（另开迁移，可选）。
- **Rock**：`gateway-reporter/m3.ts` 事件映射扩展。
- **测试**：后端 Jest（connector-event 重建、llm-proxy 去重）、rock vitest（m3 映射）、前端 tsc/build。

## 8. 风险与依赖

- **双写去重风险**：llm-proxy 与 connector-event 同源（同一轮 LLM 调用既有直通又有上报），必须二选一权威或按 `eventId`/`runId` 幂等，否则消息翻倍。
- **时序风险**：gateway-reporter 事件可能晚于直通到达，重建需容忍乱序（按 `event.seq`/`turn`/`step` 排序）。
- **存量数据**：历史空消息/缺工具的数据不回扫；如需修复历史，需补迁移脚本。
- **认领校验**：chat 会话自动注册 `connector_sessions` 后，仍需 `seatClaim.assertClaimedBy` 通过，否则 403（专属助理场景需确认认领关系）。

## 9. 关联文档

- [fix/2026-12-13-agent-bot-session-empty-message](../fix/2026-12-13-agent-bot-session-empty-message.md)
- [架构 ARCHITECTURE](../architecture/ARCHITECTURE.md)
- [AGENT_CONNECTOR_PROTOCOL](../technical/AGENT_CONNECTOR_PROTOCOL.MD)
- [Rock bot 功能地图](../guide/ROCK_BOT_FEATURE_MAP.MD)

## 10. REQ-0228 文件级实施指导（relay 路径会话轨迹重建）

> 背景：路径②（外部执行器 → `rock-llm-relay` → 云端 llm-proxy）无 gateway-reporter 事件，REQ-0225 又移除了 llm-proxy 直通的消息落库，导致 relay 会话 `agent_session` 建了、`llm_logs` 记了，但 `agent_messages` 轨迹为空。本 REQ 在 seagull 后端 llm-proxy 直通路径补回消息重建，**仅对 relay 路径生效**。

### 10.1 门控：区分 cloud-llm-adapter vs rock-llm-relay

- 不再用 `relayed` 判别（rock → Seagull LLM 语义上都应 `relayed=true`）。新增溯源头 `x-rock-llm-source`，值 `llm-adapter` | `llm-relay`。
- 重建门控 = `relaySource === 'llm-relay'`（只有 relay 路径补消息；路径① 继续由 connector-event 重建，不双写）。

### 10.2 逐文件改动点

| 文件（新增/修改） | 改动要点 | 关键接口契约 |
|---|---|---|
| `rock/packages/rock/rock-llm-relay/src/types.ts` | `PROVENANCE_HEADERS` 加 `llmSource: 'x-rock-llm-source'` | header 名常量 |
| `rock/packages/rock/rock-llm-relay/src/relay.ts` | `forward()` 注入 `x-rock-llm-source: 'llm-relay'` | 每次转发带上 `llm-relay` |
| `rock/packages/rock/cloud-llm-adapter/src/adapter.ts` | relay 路由（`route.relay===true`）注入 `x-rock-llm-source: 'llm-adapter'` | 常量 `ROCK_LLM_SOURCE_HEADER='x-rock-llm-source'`，值 `'llm-adapter'` |
| `app/backend/apps/gateway/src/gateway-proxy.service.ts` | `LLM_PROVENANCE_HEADERS` 加 `'x-rock-llm-source'` | gateway 对 `/v1/*` LLM 路径透传 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.types.ts` | `ConnectorProvenance` 加 `relaySource?: 'llm-adapter' \| 'llm-relay'` | 溯源字段 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts` | `extractProvenance` 解析 `x-rock-llm-source` → `provenance.relaySource` | 与现有 `x-seagull-*` 解析并列 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | ① `beginPassthroughTurn`：`relaySource==='llm-relay'` 时写 user（末位 user 内容）+ `$inc` per-session turn；② `recordPassthroughResult`：同条件写 assistant（正文 + tool_calls→parts）；③ 新增 helper `relayConversationMessages(protocol, body)`（messages/input → 统一消息）、`relayAssistantFromRawText(protocol, raw)`（复用 `scanJsonObjects` 解析三协议响应正文/tool_calls）、`relayTurnOf(sessionId)`/`relayUserWatermark` | user 去重用 `agent_session.metadata` 的「上一条 user 内容」水位；assistant 消息带 `turn`/`sequence`；parts 用 `type=tool_call` + `toolId`/`input` |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.spec.ts` | 单测：relaySource 门控（llm-relay 建 / llm-adapter 与 undefined 不建）、三协议解析、turn 递增、压缩后（历史变短）不重复 | — |

### 10.3 压缩安全的水位策略

- **不重放完整历史**（请求体每次带全量历史，重放会重复，且压缩会打乱前缀）。
- 每个 relayed 请求 = 一轮：写 1 条 user（末位 user 内容）+ 1 条 assistant（响应）。
- `turn`：`agent_session` 上原子 `$inc`（与历史是否压缩无关，单调）。
- user 去重：与 `agent_session.metadata` 存的「上一条 user 内容」比对，相同则跳过（压缩只删历史、不删当前轮新输入，故可靠）。
- `system` / `tool.result` 本轮不重建（在被压缩的历史里，跨轮不可靠）。

### 10.4 验收点

- 外部执行器经 relay 跑一轮真实任务后，前端 Agent 详情 Session 能查到对应 `relay-*`/`rock-relay-*` 会话，且消息轨迹非空（user 提问 + assistant 回复 + 工具调用）。
- 路径①（执行器检测）不受影响、消息不重复。
- `jest llm-proxy.service.spec.ts` 通过；rock `tsc/vitest`（改动文件）通过。

## 11. 补充：relay 路径 user 轨迹重建缺陷修复（REQ-0228 后续）

> 发现于 2026-12-13 真实会话对比：DSH `session-8652e016-7304-4460-a5db-e93015e8ae6d` ↔ Seagull `rock-relay-314084d9-a8df-4f93-9908-6cfade9e831f`。REQ-0228 用「末位 user 内容」重建轨迹，但 wire 协议为 `anthropic-messages`，会把 runtime-context 快照与工具结果也打包成 `role:user`，导致识别仍失真。本节补充修复方案。

### 11.1 现象（实测数据对照）

| 维度 | DSH 会话 | Seagull 落库 |
|---|---|---|
| 标题 | `Bot问候` | `/bot-b0005 你好吗` |
| 用户轮数 | 2 轮（`/bot-b0005 你好吗`、`今天昆明天气怎么样`） | 5 条 user 消息，`metadata.relayTurn=5` |
| turn1 user 正文 | `/bot-b0005 你好吗` | `Time sampled while preparing turn 1, step 1…`（❌ 真输入丢失） |
| turn2 user 正文 | `今天昆明天气怎么样` | 同左（✅） |
| turn3/4/5 | 无（是工具结果） | 3 条 `role=user`：`Error: DeepSeek API error (401)`、`Error: web fetch failed`、`Fetched …open-meteo…{…}`（❌ 工具结果误标 user） |
| `metadata.relayLastUser` | — | open-meteo JSON（❌ 应为末条真实输入） |

### 11.2 根因

- 标题用 `passthroughUserContent`（**第一条** user，`deriveSessionTitle` 消费）→ 标题对。
- 正文用 `relayNewUserContent`（**最后一条** `role==='user'`，`rebuildRelayTurn` 消费）→ 正文错。
- 实测 wire 协议为 `anthropic-messages`（`llm_logs.wireProtocol`），该协议把三类内容都放进 `role:user` 消息：① 真实用户输入（靠前）② `<system-reminder>` / `Time sampled …` runtime-context 快照（靠后）③ `tool_result` 块（工具循环中追加）。
- 于是「末位 user」先取到 runtime-context 快照（turn1），再取到 tool_result（turn3/4/5）：真输入丢失 + 工具结果被当新 user 轮 + `relayTurn` 膨胀 + `relayLastUser` 被污染。

### 11.3 修复方向（文件级）

| 文件 | 改动要点 | 验收点 |
|---|---|---|
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts`（`relayNewUserContent`） | 从末位向前扫描时跳过 ① `<system-reminder>` 开头的 runtime-context 快照、② `Time sampled` 行、③ `tool_result` 块，只返回**真实 user 文本**；`tool_result` 单独返回给调用方，不当作 user | turn1 正文=`/bot-b0005 你好吗`；不再有工具结果被记成 user 轮 |
| 同上（`rebuildRelayTurn` / `recordRelayAssistant`） | `tool_result` 落 `agent_parts`（type `tool_result`，挂到对应 assistant 消息，不 `$inc` turn）；`relayLastUser` 只记真实 user 文本 | `relayTurn` == 真实用户轮数；工具结果在 parts 可见 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.spec.ts` | 单测：anthropic-messages 协议下「真实 user + system-reminder + tool_result」混合请求体 → 只识别真实 user；tool_result 不触发 turn 自增 | jest 通过 |
| 同上（`relayAssistantFromRawText` + `recordRelayAssistant`） | 三协议解析器补 `reasoning` 提取（chat `reasoning_content` / responses `reasoning` / anthropic `thinking`+`thinking_delta`）；`recordRelayAssistant` 落 `reasoning` part | 模型思考在 parts 可见（type=reasoning） |

### 11.4 硬约束：消息轨迹页不可丢

- Session 详情「消息轨迹」视图（`SessionDrawer.tsx` + `useSessionState.ts`）是用户可见面，**修复不得删除/清空既有消息，也不得移除 relay 路径的消息落库**（否则 relay 会话轨迹变空）。
- 修复本质是「纠正识别逻辑」（区分真实 user / runtime-context / tool_result），不是「停写消息」。
- 存量失真会话（如 `rock-relay-314084d9-…`）不回扫（可选另开迁移）；新会话按修正后逻辑落库。
