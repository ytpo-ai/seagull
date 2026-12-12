# Requirement: REQ-0226_CLOUD_LLM_ADAPTER_SESSION_CONTENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0226 |
| 所属 Feature | [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296，follow-up） |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | 6b19248bce8d28e391194fb8-d82f5631-5718-459c-ac36-75f19b64c353 |
| 状态 | done |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

PLAN-0296 已用 connector-event 全量重建 gateway-reporter（DSH `session/event`）轨迹。但 `cloud-llm-adapter`（Rock 委派器自身 LLM 调用，路径①直连云端 llm-proxy）产生的会话内容——system/user/assistant/tool/step——是否也完整进入 Seagull 的 `agent_sessions + agent_messages + agent_parts` 尚未确认。llm-proxy 直通已降级为只回 usage/cost/llm_logs、不再落消息，因此路径①的会话内容必须依赖 gateway-reporter 上报的 DSH 事件来重建，需确认这条链路完整无缺口。

### 2.2 目标

让 `cloud-llm-adapter` 的会话内容（system/user/assistant/tool/step）被 Seagull 完全收集，与 gateway-reporter 轨迹形态一致、一一对应。

### 2.3 验收条件

- [x] cloud-llm-adapter 路径产生的 user/assistant/tool/step 内容，在 Seagull 的 `agent_messages + agent_parts` 中完整可查（不含空 assistant、不丢工具调用/结果）。
- [x] 确认/补齐：cloud-llm-adapter 的 DSH 事件被 gateway-reporter 正常上报并重建（session 归属正确、无整批拒收）。
- [x] 单测：一条 cloud-llm-adapter 产生的 DSH 事件流回放后，messages/parts 与事件一一对应。

## 3. 技术方案摘要

排查「cloud-llm-adapter 会话内容 → DSH session/event → gateway-reporter → connector-event 重建」完整链路，找出缺失点并补齐（可能涉及 Rock 侧事件上报 / 云端重建路由 / llm-proxy 直通内容旁路）。具体实现由执行 agent 落地。

### 影响范围

- **后端**：connector-event 重建 / llm-proxy 直通内容回收（如需）。
- **Rock**：cloud-llm-adapter / gateway-reporter（如需）。
- **前端**：无。
- **数据库**：无（沿用 agent_messages/agent_parts）。

## 4. 关联文档

- [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296）
- [AGENT_CONNECTOR_PROTOCOL](../../docs/technical/AGENT_CONNECTOR_PROTOCOL.MD)

## 5. 实现说明（REQ-0226 补齐）

### 5.1 根因

路径①（cloud-llm-adapter，Rock 委派器自身 LLM 调用）的 DSH 事件内容（system/user/assistant/tool/step/turn）映射与云端重建链路已由 REQ-0225 就绪，但存在一个**归属缺口**：

- `gateway-reporter` 上报信封（`RockReportEvent`）只带 `sessionId`（DSH 会话 id），**不带上 `agentBotId`**。
- 路径①的 DSH 会话 id（如 `bot-test-<uuid>`、任务会话 id）与 agent-bot id **不相等**。
- 云端 `connector-gateway.report()` 对未注册 chat 会话兜底时只能 `agentBotId = event.agentBotId || event.sessionId`，落到 `sessionId` 当 bot id → `seatClaim.assertClaimedBy` 校验失败（403），事件整批拒收，轨迹不落库。

### 5.2 补齐动作

| 仓库 | 文件 | 改动 |
|---|---|---|
| Rock | `packages/rock/gateway-reporter/src/types.ts` | `RockReportEvent` 新增 `agentBotId?: string` |
| Rock | `packages/rock/gateway-reporter/src/index.ts` | 上报时从 live agent（`ctx.agents.get(session.id).options.agentId`）解析 bot id 并 stamp 到信封；新增 `resolveAgentBotId` helper + `toReportEvent` 补参 |
| Rock | `packages/rock/gateway-reporter/tests/index.spec.ts` | 新增 `resolveAgentBotId` / `toReportEvent` 用例（含 path① stamp agentBotId） |
| Seagull | `connectors/seat-claim/seat-claim.service.ts` | 新增 `assertOwnedBy`（认领 ∪ 专属助理 ∪ aiProxy 均可上报），供 report() 归属校验 |
| Seagull | `connectors/gateway/connector-gateway.service.ts` | `report()` 改走 `assertOwnedBy`；`ensureSessionForReport` bot 解析优先级补「agent_sessions.ownerId 反查」（旧缓冲事件缺 agentBotId 时也能恢复归属） |
| Seagull | `connectors/gateway/connector-gateway.service.spec.ts` + `seat-claim.service.spec.ts` | 新增专属助理归属 / sessionId→botId 反查 / assertOwnedBy 用例 |
| Seagull | `connectors/llm-proxy/llm-proxy.service.ts` | `passthroughUserContent` 改取**第一条** user 消息（真实任务），不再取末位 runtime-context 快照，修正会话 title |
| Seagull | `connectors/connector-event.service.ts` | 第一条真实 user 消息（`source=user`）补写会话 title（覆盖 `Chat 会话`/历史 `<system-reminder>`），runtime-context 快照与后续轮次不覆盖 |
| Seagull | `connectors/gateway/connector-gateway.service.ts` + `connector-gateway.controller.ts` | `report()` 逐事件容错：单条归属失败仅拒绝该条、其余正常入库（不再一条坏事件卡死 gateway-reporter 整批队列）；`writeError` 补 not owned/not visible → 403 |
| Seagull | `connectors/connector-event.service.ts` | 修复 `appendMessageId` 的 `$setOnInsert.messageIds` 与 `$addToSet.messageIds` 同路径冲突（MongoDB 报 `would create a conflict`，导致消息从未挂到会话 messageIds、前端读不到） |

> 专属助理（`exclusiveAssistantAgentId`）不在 `seat_claims`，原 `assertClaimedBy` 只认 seat_claims → 专属助理会话即便补上 agentBotId 仍会 403。故 report() 归属校验改用 `assertOwnedBy`（对齐 `registerSession`/`runTask` 已有的 `listEmployeeBotIds` 语义）。

### 5.3 验证

- Rock：`pnpm exec vitest run packages/rock/gateway-reporter` → 3 files / 17 tests 通过；`tsc -p packages/rock/gateway-reporter/tsconfig.json --noEmit` 通过。
- Seagull：`jest llm-proxy.service.spec.ts connector-event.service.spec.ts connector-gateway.service.spec.ts seat-claim.service.spec.ts` → 4 suites / 62 tests 通过（含「一条完整 DSH 事件流回放 → messages/parts 与事件一一对应」）；`tsc -p apps/agents/tsconfig.app.json --noEmit` 通过；eslint（改动文件）通过。
