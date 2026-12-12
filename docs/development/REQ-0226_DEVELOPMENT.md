# Development: REQ-0226_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0226_DEVELOPMENT |
| 关联 Requirement | [REQ-0226 cloud-llm-adapter 会话内容完整收集](../requirement/REQ-0226_CLOUD_LLM_ADAPTER_SESSION_CONTENT.md) |
| 所属 Feature | [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296，follow-up） |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | 6b19248bce8d28e391194fb8-d82f5631-5718-459c-ac36-75f19b64c353 |
| 开发日期 | 2026-12-13 |
| 状态 | 已完成 |

## 2. 实现摘要

让 `cloud-llm-adapter`（Rock 委派器自身 LLM 调用，路径①直连云端 llm-proxy）的会话内容（system/user/assistant/tool/step）完整落到 seagull 的 `agent_messages + agent_parts`，与 gateway-reporter 轨迹形态对齐。REQ-0225 已就绪「DSH 事件映射 → connector-event 全量重建」链路，本需求补齐路径①的归属与展示缺口：

1. **Rock 侧归属补齐**：gateway-reporter 上报信封新增 `agentBotId`，从 live agent 的 `options.agentId`（= Seagull agent-bot id）解析并 stamp，避免云端把 DSH session id 误当 bot id。
2. **云端归属校验扩展**：专属助理（`exclusiveAssistantAgentId`）不在 `seat_claims`，原 `assertClaimedBy` 只认认领关系导致专属助理会话 403。新增 `assertOwnedBy`（认领 ∪ 专属助理 ∪ aiProxy）。
3. **云端会话归属兜底**：`ensureSessionForReport` 的 bot 解析优先级 = 事件 `agentBotId` → `agent_sessions.ownerId` 反查（llm-proxy 已归属）→ `sessionId`。
4. **云端逐事件容错**：`report()` 单条归属/入库失败仅拒绝该条，不再 `throw` 中止整批（否则一条坏事件永久卡死 gateway-reporter 批量队列）。
5. **会话 title 修正**：llm-proxy `passthroughUserContent` 改取第一条 user 消息（真实任务），不再取末位 runtime-context 快照；connector-event 第一条真实 user 消息补写/覆盖 title。
6. **messageIds 冲突修复**：`appendMessageId` 移除 `$setOnInsert.messageIds`（与 `$addToSet.messageIds` 同路径冲突），消息正确挂到会话。

## 3. 代码改动点

### Rock（`rock/` 独立 git 仓库）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/gateway-reporter/src/types.ts` | `RockReportEvent` 新增 `agentBotId?: string` |
| `packages/rock/gateway-reporter/src/index.ts` | `toReportEvent` 补 `agentBotId` 参数并 stamp；新增 `resolveAgentBotId`（从 `ctx.agents.get(session.id).options.agentId` 解析）；`apply` 注入 `agents` 服务 |
| `packages/rock/gateway-reporter/tests/index.spec.ts` | 新增 `resolveAgentBotId` / `toReportEvent`（path① stamp agentBotId）用例 |

### 后端（`app/backend/apps/agents`）

| 文件 | 改动说明 |
|------|----------|
| `modules/connectors/seat-claim/seat-claim.service.ts` | 新增 `assertOwnedBy`（`listEmployeeBotIds` 语义：认领 ∪ 专属助理 ∪ aiProxy） |
| `modules/connectors/gateway/connector-gateway.service.ts` | `report()` 改走 `assertOwnedBy` + 逐事件 try/catch 容错；`ensureSessionForReport` bot 解析补 `agent_sessions.ownerId` 反查（注入 `agentSessionModel`） |
| `modules/connectors/gateway/connector-gateway.controller.ts` | `writeError` 补 `not owned`/`not visible` → 403 映射 |
| `modules/connectors/connector-event.service.ts` | 新增 `ensureSessionTitle`（第一条真实 user 消息补写 title）+ `sessionTitleOf`；修复 `appendMessageId` 的 `$setOnInsert.messageIds` 与 `$addToSet.messageIds` 冲突 |
| `modules/connectors/llm-proxy/llm-proxy.service.ts` | `passthroughUserContent` 改取第一条 user 消息（真实任务） |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `connectors/seat-claim/seat-claim.service.spec.ts` | 新增 `assertOwnedBy`（认领/专属助理/aiProxy 通过、其余 403） |
| `connectors/gateway/connector-gateway.service.spec.ts` | 新增专属助理归属 / `agentBotId` 归属 / sessionId→botId 反查 / 批量单条失败仅拒绝该条用例 |
| `connectors/connector-event.service.spec.ts` | 新增真实 user 消息补写 title（快照/后续轮次不覆盖）用例 |
| `connectors/llm-proxy/llm-proxy.service.spec.ts` | 新增 title 取第一条 user 消息用例 |

### 数据库 / Schema

无 schema 变更（沿用 `agent_messages` / `agent_parts` / `agent_sessions`）。

## 4. 验证结果

- [x] 后端 Jest：seat-claim / connector-gateway / connector-event / llm-proxy → 4 suites / 62 tests 通过
- [x] 后端 `tsc -p apps/agents/tsconfig.app.json --noEmit` 通过；eslint（改动文件）通过
- [x] Rock vitest：gateway-reporter → 3 files / 17 tests 通过；`tsc -p .../tsconfig.json --noEmit` 通过
- [x] 功能验证（实测 `runner-detect-f00e7546-5e31-44e8-a6e3-eef032ae63f9`）：重载 backend 后 gateway-reporter 队列排空（`events.jsonl` 658→0，`connector_events` 78→524），会话 `agent_messages=13`（system/user/assistant）、`agent_parts=56`（tool_call 18 + tool_result 18 + step_start/step_finish 各 10）、title=执行器检测、`messageIds=13`，前端可查

## 5. 踩坑记录

- **专属助理不是 `seat_claims`**：Van 的专属助理 `6b1924bb47ac02303c6986ab` 通过员工 `exclusiveAssistantAgentId`/`aiProxyAgentId` 绑定，原 `assertClaimedBy` 只查 `seat_claims` → 专属助理会话 403。改 `assertOwnedBy`（对齐 `registerSession`/`runTask` 已用的 `listEmployeeBotIds`）。
- **旧缓冲事件缺 `agentBotId`**：Rock 宿主旧代码未打标，云端靠 `agent_sessions.ownerId`（llm-proxy 直通已归属）反查兜底归因，避免强依赖 reporter 打标。
- **一条坏事件卡死整批**：gateway-reporter 批量上报里，单条归属失败 `throw` 会中止整批 → 队列永久卡死、后续事件全堵。改逐事件 try/catch 仅 `rejected`。
- **`$setOnInsert.messageIds` 与 `$addToSet.messageIds` 冲突**：MongoDB 报 `Updating the path 'messageIds' would create a conflict`，导致消息从未挂到会话 `messageIds`（前端按 `messageIds` 查不到）。移除 `$setOnInsert.messageIds`（`$addToSet` 会在字段缺失时自动建数组）；已回填 5 个受影响会话的 `messageIds`。
- **runtime-context 快照污染 title**：DSH 请求体 `messages` 顺序为 `[system, user(真实任务), user(runtime-context 快照)]`，`passthroughUserContent` 原取末位 user = `<system-reminder>`。改取第一条 user。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-12-13 | 执行器检测会话内容不展示（专属助理 403 / 队列卡死 / messageIds 冲突 / title 错） | 见本需求实现，未单列 fix 文档 |
