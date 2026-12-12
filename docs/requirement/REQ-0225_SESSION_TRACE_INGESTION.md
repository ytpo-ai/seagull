# Requirement: REQ-0225_AGENT_SESSION_TRACE_INGESTION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0225 |
| 所属 Feature | [agent/runtime](../feature/AGENT_RUNTIME.md) + [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296） |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-428fb11d-ec41-4d69-bc32-e6f9a4292181 |
| 状态 | done |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

agent bot 的 Session 消息轨迹严重失真：工具调用/工具结果、系统提示词、真实用户任务全部缺失，assistant 消息大面积空，无法按「第几轮 / 多少步 / 工具调用」查看。根因是「connector-event 上报链路被整批拒收 + LLM Proxy 直通只落扁平文本」两处断点。详见 [PLAN-0296](../plan/SESSION_TRACE_INGESTION_PLAN.md)。

### 2.2 目标

一步到位地把 agent session 轨迹按 DSH 的 turn/step/tool 形态完整、一致落库，使 Seagull Session 视图能像 DSH 一样查看「第 N 轮 · 第 K 步 · 工具调用」的轨迹与统计。

### 2.3 验收条件

- [x] Rock `gateway-reporter/m3.ts` 映射出 `system.message`/`user.message`/`assistant.message`/`tool.call`/`tool.result`/`step.*`/`turn.*`，payload 带 `turn`/`step` 与正文/思考/工具调用。
- [x] 云端 `connector-gateway.report()` 对未注册的 chat 会话不再 reject（自动兜底建 session）。
- [x] 云端 `connector-event.routeEvent` 把上述事件全量重建成 `agent_messages` + `agent_parts`（tool_call/tool_result/step_start/step_finish），不再只落 action-logs。
- [x] 一条完整 DSH 事件流回放后，`agent_sessions`/`agent_messages`/`agent_parts` 与事件一一对应（系统/用户/assistant/工具/step 全齐）。
- [x] LLM Proxy 直通不再重复落 user/assistant 消息（只回 usage/cost/llm_logs）。
- [x] `agent_messages` 带 `turn` + `stepIndex`，`agent_parts` 带 `type`，前端 Session 抽屉按 turn/step/tool 分组展示。
- [x] 后端 Jest（connector-event 重建、llm-proxy 去重）、rock vitest（m3 映射）、前端 tsc/build 全通过。

## 3. 技术方案摘要

以 `connector_events`（gateway-reporter 全量事件）为权威轨迹源，云端按事件类型全量重建 `agent_sessions + agent_messages + agent_parts`；LLM Proxy 直通降级为只回 usage/cost/llm_logs；`agent_messages` 新增 `turn` 字段。详见 [PLAN-0296 §4/§5](../plan/SESSION_TRACE_INGESTION_PLAN.md)。

### 影响范围

- **后端**：`connector-event.service`、`connector-gateway.service`、`llm-proxy.service`、`agent-message.schema`、`agent-part.schema`、`runtime-persistence.service`。
- **前端**：`components/agent-detail/SessionDrawer.tsx`、`hooks/useSessionState.ts`。
- **Rock**：`packages/rock/gateway-reporter/src/m3.ts`。
- **数据**：`agent_messages` 新增 `turn`；`agent_parts` 复用现有 type；存量数据不回扫（另开迁移可选）。

## 4. 关联文档

- [PLAN-0296](../plan/SESSION_TRACE_INGESTION_PLAN.md)
- [fix/2026-12-13-agent-bot-session-empty-message](../fix/2026-12-13-agent-bot-session-empty-message.md)
