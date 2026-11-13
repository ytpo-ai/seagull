# Requirement: AGENT_RUNTIME_REQ-004_SDK_EVENT_INGESTION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_RUNTIME_REQ-004 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（运行时）· [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆抽取）· [USAGE_BILLING](../feature/USAGE_BILLING.md)（usage 聚合） |
| 所属 Plan | [SEAGULL_CP_M3_EVENT_INGESTION_PLAN](../plan/SEAGULL_CP_M3_EVENT_INGESTION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

LLM Proxy 只能回传「模型调用」维度，拿不到「工具调用轨迹 / 步骤里程碑 / 会话生命周期」等全量细节。本需求落地 SDK 事件上报端点，让外部 agent 回传四类事件，供记忆整理、评价反馈、Skill 总结使用（D-020）。事件按 REQ-003 的 `sessionId` 挂靠。

### 2.2 目标

1. 四类事件 schema（`AGENT_CONNECTOR_PROTOCOL.MD` §6.2）：`session.*` / `llm.*` / `tool.*` / `step.*`（含 `run.complete`）。
2. `POST /v1/connectors/sessions/:id/events`（单条或批量）+ `eventId` 幂等去重。
3. 事件来源校验（B4）：复用 Agent Key Bearer 鉴权 + `sessionId` 归属校验，拒绝跨 agent 越权上报（首版不做 HMAC）。
4. `run.complete` 冲刷屏障（B2）：complete 到达后 30s 延迟窗口聚合末批 `llm.usage`，再触发记忆抽取/评价。
5. 事件去向：`llm.usage` → usage 聚合；`tool.*` → `agent_action_logs`；`step.complete`/`run.complete` → 触发记忆抽取；`run.complete` → 记录供 `agent_run_scores`。
6. 薄 TS SDK（P4）：`@seagull/agent-sdk` 薄封装（`sessions.create`/`getContext`/`emit`/`complete`）。

### 2.3 验收条件

- [ ] `POST /v1/connectors/sessions/:id/events` 可用：单条与批量均落库/路由。
- [ ] 幂等：同 `eventId` 重复上报去重（唯一索引，不重复计数/重复触发）。
- [ ] 来源校验：A 的 key 报 B 的 session → 403；无效 key → 401。
- [ ] 冲刷屏障：`run.complete` 到达后末批 `llm.usage` 在 30s 窗口内被聚合，不丢成本。
- [ ] 去向：`llm.usage` 落 usage 聚合；`tool.call/result` 落 `agent_action_logs`；`run.complete` 触发记忆抽取/评价记录。
- [ ] 薄 SDK：`createSession`/`getContext`/`emit`/`complete` 四方法可用。
- [ ] 敌意 QA：伪造 usage 不误告警、重复 complete 不重复触发、跨 agent 越权被拒。
- [ ] 可观测：事件接收量/丢弃率/幂等去重率/来源拒绝率埋点 + runbook。
- [ ] 相关测试通过；`AGENT_RUNTIME` / `AGENT_MEMO` / `USAGE_BILLING` 追溯表登记；roadmap §5 M3 状态更新。

## 3. 技术方案摘要

- **类型**：`modules/connectors/contracts/connector-event.types.ts`（四类事件 payload 定义，`eventId`/`sessionId`/`type`/`timestamp`/`payload`）。
- **service**：`modules/connectors/connector-event.service.ts`（`ingest(sessionId, events)`：来源校验 → eventId 幂等 → 按 type 路由去向 → `run.complete` 冲刷缓冲）；幂等用 MongoDB 唯一索引（`eventId`）。
- **controller**：`modules/connectors/connector-event.controller.ts`（`POST /v1/connectors/sessions/:id/events`），Bearer 鉴权 + session 归属校验。
- **冲刷屏障**：内存 pending 缓冲（`sessionId → 末批 llm.usage`）+ `run.complete` 后 30s 定时 flush（B2）。
- **去向**：`llm.usage` → 复用 usage 聚合（`agent_messages` + `usage_daily_snapshots`）；`tool.*` → `agent_action_logs`；`step.complete`/`run.complete` → `MemoryWriteService`；`run.complete` → `agent_run_scores` 记录。
- **SDK**：`libs/agent-sdk`（或 `packages/agent-sdk`）薄封装 HTTP 通路（`SeagullClient`），无业务逻辑。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/`（event service/controller + types）+ `memory-write` 联动。
- **前端**：无。
- **数据库**：复用 `agent_action_logs` / `agent_messages` / `agent_run_scores` / `usage_daily_snapshots`；事件幂等索引。
- **API**：`POST /v1/connectors/sessions/:id/events`（对外）。
- **SDK**：新增薄 TS 包。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_RUNTIME_REQ-004_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：B2（30s 冲刷窗口）/ B4（来源校验）/ S2（事件丢失重试幂等）/ S4（竞态）/ CRITICAL #5（可观测）。
- **边界**：完整 HR 考核（3 维）属 M4，本需求只记录 `run.complete` 供 `agent_run_scores` 使用。
- **依赖**：REQ-003（session 归属）+ M2（`AgentApiKeyService`）+ M1（`MemoryWriteService`）。
