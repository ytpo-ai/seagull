# Plan: SEAGULL_CP_M3_EVENT_INGESTION（M3 · SDK 事件上报）

> 本文件是 [`SEAGULL_CONTROL_PLANE_PLAN`](./SEAGULL_CONTROL_PLANE_PLAN.md) 顶层 roadmap 的 **M3 里程碑 sub-plan**。
> M3 补齐「深度接入」的 SDK 事件上报通路：外部 agent 工具在 LLM Proxy（零改造）之外，通过 `POST /connectors/sessions` 绑定角色、`GET /context` 拉取角色上下文、`POST /connectors/sessions/:id/events` 回传全量细节（上下文 / 工具调用 / usage / 执行轨迹），供记忆整理、评价反馈、Skill 总结使用。
>
> 上游决策依据：`docs/product/DECISIONS.md` D-001（双通道）/ D-018（HTTP REST + SSE + 薄 TS SDK）/ D-020（四类事件 + 幂等）；技术设计沿用 [`AGENT_CONNECTOR_PROTOCOL.MD`](../technical/AGENT_CONNECTOR_PROTOCOL.MD) §6（SDK 事件上报协议）/ §7（薄 SDK）/ §9 P2–P4。护栏约束：`CEO_REVIEW.md` B2（run.complete 前 30s 冲刷窗口）/ B3（createSession 幂等）/ B4（事件来源校验复用 Agent Key）/ S2（事件丢失重试幂等）/ S4（数据竞态）/ CRITICAL #5（可观测）。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | 跨模块：[AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（会话/事件端点）· [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆抽取触发）· [USAGE_BILLING](../feature/USAGE_BILLING.md)（usage 聚合） |
| 上游 roadmap | [SEAGULL_CONTROL_PLANE_PLAN](./SEAGULL_CONTROL_PLANE_PLAN.md) §4 M3 |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

M2 已兑现「零改造接入」的 LLM Proxy 通路（`/v1/chat/completions` 8 步流水线）。Proxy 只拿到「模型调用」维度，拿不到「工具调用轨迹 / 步骤里程碑 / 会话生命周期」等**全量细节**，而这些是记忆整理、行为评价、Skill 总结的原料。M3 在 M2 基座（`AgentConnector` SPI + `AgentApiKeyService` + `MemoryRouterService`）上补齐「深度接入」的**连接/上下文 + 事件上报**两条通路，让外部 agent 能感知角色并回传细节。

核心原则：**内建 runtime 与外部工具走同一套 `AgentConnector` 接口**；M3 只落**外部 HTTP 通路**（session/context/events REST + 薄 SDK），不改造内建 runtime 调用点。

## 3. 目标

1. **连接·绑定角色（P2）**：`POST /v1/connectors/sessions` 建会话（校验 agentId + tier + 场景 + 解析注入层），`GET /v1/connectors/sessions/:id/context` 拉取 RoleContext（identity + memory + skills + tier + model），`POST /v1/connectors/sessions/:id/complete` 结束会话。
2. **createSession 幂等（B3）**：客户端 `idempotencyKey`（或 `connectorType+agentId+scenario` 去重），防重复开会话导致额度/记忆错挂。
3. **SDK 事件上报（P3）**：四类事件 schema（`session.*` / `llm.*` / `tool.*` / `step.*`，含 `run.complete`）+ `POST /v1/connectors/sessions/:id/events`（单条/批量）+ `eventId` 幂等。
4. **事件来源校验（B4）**：复用 Agent API Key Bearer 鉴权，并校验 `sessionId` 归属该 `agentId`，拒绝跨 agent 越权上报（首版不做 HMAC 签名）。
5. **run.complete 冲刷屏障（B2）**：`run.complete` 到达后 30s 延迟窗口聚合末批 `llm.usage`，防乱序导致评价成本维度失真。
6. **事件去向**：`llm.usage` → usage 聚合；`tool.*` → `agent_action_logs`；`step.complete`/`run.complete` → 触发记忆抽取；`run.complete` → 记录供 `agent_run_scores` 评价。
7. **薄 TS SDK（P4）**：`@seagull/agent-sdk` 薄封装（`sessions.create` / `getContext` / `emit` / `complete`），无业务逻辑，任何语言可直接调 REST。
8. **可观测（CRITICAL #5）**：事件接收量 / 丢弃率 / 幂等去重率 / 来源拒绝率指标 + `system_alert` 告警 + runbook（事件丢失重试、幂等回放）。

## 4. 执行步骤

1. [x] **REQ-003 · Connector Session + Context 端点**：新增 `connector_sessions` schema（`sessionId`/`agentId`/`connectorType`/`scenario`/`contextLayers`/`idempotencyKey`/`status`）+ `connector-session.service`（createSession 幂等 B3 + getContext 组装 RoleContext + completeSession）+ `connector-session.controller`（`POST /v1/connectors/sessions`、`GET /v1/connectors/sessions/:id/context`、`POST /v1/connectors/sessions/:id/complete`）+ 单测。

2. [x] **REQ-004 · SDK 事件上报端点**：四类事件 schema（`connector-event.types.ts`）+ `connector-event.service`（eventId 唯一幂等 + 来源校验 B4 + 事件去向路由）+ `connector-event.controller`（`POST /v1/connectors/sessions/:id/events`，单条/批量）+ 单测。

3. [x] **run.complete 冲刷屏障（B2）**：`run.complete` 到达后 30s 延迟窗口聚合末批 `llm.usage`（内存 pending 缓冲 + 定时 flush），再写 `run.completed` 标记。

4. [x] **薄 TS SDK（P4）**：`libs/agent-sdk` 薄封装 `SeagullClient`（createSession / getContext / emit / emitBatch / complete），DX 优先，无业务逻辑。

5. [x] **gateway 转发**：扩展 `gateway-proxy.service.ts` 的 `/v1/*` 前缀重写（`/v1/*` → `/api/v1/*`），使外部 agent 经 gateway（`:3100`）唯一入口访问。

6. [x] **可观测 + 测试 + 文档**：埋点（`run.complete.flushed` 日志 + 去向路由告警日志）+ runbook；幂等/来源校验/冲刷窗口/敌意 QA（伪造 usage、重复 complete、跨 agent 越权上报）断言；更新 `AGENT_RUNTIME` / `AGENT_MEMO` / `USAGE_BILLING` 追溯表 + 回链 roadmap §5。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：M3 的「会话/上下文端点」（P2，前置基础）与「事件上报 + 薄 SDK」（P3+P4，上层功能）是两个**可独立验收**的子交付物（会话可独立建会/拉上下文验收；事件可独立上报/幂等/去向验收），故 **1 plan → 2 requirement**（与 roadmap §5「预计 requirement: 1–2」一致）。

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| AGENT_RUNTIME_REQ-003 | Connector Session + Context 端点（角色绑定 + 上下文拉取 + createSession 幂等） | [AGENT_RUNTIME_REQ-003_CONNECTOR_SESSION_CONTEXT](../requirement/AGENT_RUNTIME_REQ-003_CONNECTOR_SESSION_CONTEXT.md) | done |
| AGENT_RUNTIME_REQ-004 | SDK 事件上报（四类事件 schema + 幂等 + 来源校验 + 冲刷窗口 + 去向 + 薄 SDK） | [AGENT_RUNTIME_REQ-004_SDK_EVENT_INGESTION](../requirement/AGENT_RUNTIME_REQ-004_SDK_EVENT_INGESTION.md) | done |

## 6. 关键影响点

- **后端**（`app/backend/apps/agents/src/modules/connectors/`）：新增 `connector-session.*` / `connector-event.*`（controller + service）+ `connector-session.schema.ts` + `connector-event.types.ts`；`memory-write` 联动（记忆抽取触发）。
- **gateway**：`gateway-proxy.service.ts` 扩展 `/v1/connectors/*` 前缀重写。
- **数据库**：新增 `connector_sessions` 集合；复用 `agent_action_logs` / `agent_messages` / `agent_run_scores` / `usage_daily_snapshots`。
- **前端**：无（SDK 为独立薄封装 + REST 能力）。
- **API**：`POST /v1/connectors/sessions`、`GET /v1/connectors/sessions/:id/context`、`POST /v1/connectors/sessions/:id/complete`、`POST /v1/connectors/sessions/:id/events`（均对外，Bearer agent key 鉴权）。
- **测试**：幂等 / 来源校验 / 冲刷窗口 / 敌意 QA（伪造 usage / 重复 complete / 跨 agent 越权）。
- **文档**：`AGENT_RUNTIME` / `AGENT_MEMO` / `USAGE_BILLING` 追溯表 + roadmap §5。

## 7. 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| `run.complete` vs 末条 `llm.usage` 乱序 | 评价 costEfficiency 失真 | B2：30s 冲刷窗口（延迟聚合），complete 后不立即触发评价 |
| 事件伪造（假 usage / 假 tool.call） | 成本刷爆误告警 / 污染记忆评价 | B4：复用 Agent Key 鉴权 + session 归属校验；首版不做 HMAC 签名 |
| 重复 createSession | 同一 agent 多 session，额度/记忆错挂 | B3：`idempotencyKey` 唯一约束（或 connectorType+agentId+scenario 去重） |
| 事件丢失（外部 agent 崩溃未上报） | 记忆/评价缺数据 | S2：eventId 幂等 + 客户端重试；可观测事件丢失率指标 |
| 依赖 | — | 依赖 M2（`AgentApiKeyService` / `MemoryRouterService` / `resolveRoleTier` / `AgentConnector` SPI）；复用 `MemoryWriteService` / `agent_action_logs` / `agent_run_scores` |

## 8. 备注

- 本 sub-plan 不承载实现级细节（schema 字段终态、事件去向服务方法签名、冲刷缓冲实现），下沉到 requirement + development。
- 事件去向中「记忆抽取触发」复用 M1 已落地的 `MemoryWriteService`；「行为评价」M3 只记录 `run.complete` 供 `agent_run_scores` 使用，完整 HR 考核（3 维）属 M4。
- 与 roadmap §4 依赖关系一致：M3 依赖 M2，为 M4（工作队列 + 评价/Skill）提供「全量细节回流」基座。
- 端点位置：`/v1/connectors/*` 实现在 `apps/agents`（复用 `AgentApiKeyService` / `MemoryRouterService`），gateway 作为对外唯一入口扩展 `/v1/*` 前缀重写——外部 agent 指向 gateway（`:3100`）。
