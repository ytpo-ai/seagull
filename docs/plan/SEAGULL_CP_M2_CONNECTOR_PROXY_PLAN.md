# Plan: SEAGULL_CP_M2_CONNECTOR_PROXY（M2 · Connector SPI + LLM Proxy）

> 本文件是 [`SEAGULL_CONTROL_PLANE_PLAN`](./SEAGULL_CONTROL_PLANE_PLAN.md) 顶层 roadmap 的 **M2 里程碑 sub-plan**。
> M2 把外部 agent 工具（Pi / OpenCode / Codex / Kimi Work）**零改造接入**：把 `base_url` 指向 Seagull、填入 agent API Key，即可以某 seagull agent 角色调用 LLM——继承渠道、注入记忆、受额度约束、走成本感知路由。
>
> 上游决策依据：`docs/product/DECISIONS.md` D-001（双通道）/ D-002（内建 runtime 降级为 connector）/ D-003（记忆注入自动为主 + 拉取兜底）/ D-009（以角色执行 + 职级↔模型档位）/ D-016（场景决定注入层）/ D-019（Agent 长期 API Key）/ D-021（额度只告警）/ D-022（3 档路由 + 覆盖）/ D-023（system 前缀注入）；技术设计沿用 [`AGENT_CONNECTOR_PROTOCOL.MD`](../technical/AGENT_CONNECTOR_PROTOCOL.MD) 与 [`LLM_PROXY_ROUTING_AND_QUOTA.MD`](../technical/LLM_PROXY_ROUTING_AND_QUOTA.MD)。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | 跨模块：[AGENT_MG](../feature/AGENT_MG.md)（API Key）· [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（Connector/Proxy）· [USAGE_BILLING](../feature/USAGE_BILLING.md)（额度）· [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆注入） |
| 上游 roadmap | [SEAGULL_CONTROL_PLANE_PLAN](./SEAGULL_CONTROL_PLANE_PLAN.md) §4 M2 |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

M0/M1 已兑现「身份固定 + 外部 Mem0 记忆语义闭环」，记忆编排层（`memory-router` recall + 降级语义）就绪。M2 在此基础上铺控制平面的**接入轨**：让外部 agent 工具零改造接入 LLM（D-001 核心价值），并把「渠道继承 / 记忆注入 / 额度约束 / 成本感知路由」四项管控能力统一收口到一条 Proxy 流水线。

核心原则：**内建 runtime（D-002）与外部工具走同一套 `AgentConnector` 接口**——接口传输无关，内部走进程内调用、外部走 HTTP；本里程碑只落「零改造」的 LLM Proxy 通路（外部工具 base_url 指向 Seagull），「深度接入」的 SDK 事件上报留给 M3。

## 3. 目标

1. **Agent API Key 生命周期（S3/D-019）**：每个 seagull agent 一个长期 API Key，加密/哈希存储，支持生成/列表/轮换/失效/过期，与既有 Project API Key 分层（agent 级）。
2. **AgentConnector SPI + registry + `internal` connector（D-002）**：抽象传输无关的 `AgentConnector` 接口 + 注册表 + `internal` 内建实现（适配现有 runtime 执行链路）。
3. **LLM Proxy 对外端点（D-001/D-003）**：`POST /v1/chat/completions`（OpenAI-compatible，支持 SSE），跑通 8 步流水线——鉴权→渠道解析→额度→记忆注入→模型路由→转发上游→usage 回收。
4. **额度 v1 只告警（B5/D-021）**：复用现有 usage 快照 + `agent.cost.exceeded` 事件，超限告警不阻断。
5. **可观测（CRITICAL #5）**：Proxy 通路上线即带指标（鉴权失败率、额度命中、`llm.routed`、上游错误、注入延迟）+ 告警 + runbook（降级回退 = 外部 agent 改回 base_url）。

## 4. 执行步骤

1. [x] **REQ-003 · Agent API Key 生命周期**：新增 `agent_api_keys` schema（`keyHash` sha256 + `keyPrefix` + `name` + `isActive` + `expiresAt` + `lastUsedAt`，对齐 `ProjectApiKey` 模式）+ `agent-api-key.service`（生成/校验/轮换/失效/过期）+ 管理接口 + 单测。

2. [x] **REQ-004 · Connector SPI + registry + internal**：新增 `contracts/agent-connector.interface.ts`（`AgentConnector`/`CreateSessionInput`/`SessionInfo`/`RoleContext` 等传输无关类型）+ `connector-registry`（注册 + 按 id 解析）+ `internal` connector（进程内适配现有 runtime，D-002）+ 单测。

3. [x] **REQ-005 · LLM Proxy 8 步流水线**：新增 `llm-proxy.controller`（`POST /v1/chat/completions`，OpenAI-compatible + SSE 透传）+ 8 步流水线服务（鉴权→渠道解析→额度→记忆注入→模型路由→转发→usage 回收）+ gateway 新增 `/v1/*` 转发 + 可观测埋点 + 测试。

4. [x] **测试 + 文档**：8 步断言 + 流式透传 + 敌意 QA（伪造 usage / 无效 key / 超限告警不误报）；更新 `AGENT_MG` / `AGENT_RUNTIME` / `USAGE_BILLING` / `AGENT_MEMO` 追溯表 + 回链 roadmap §5。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：M2 的「API Key」「Connector SPI」「LLM Proxy」是三个**可独立验收**的子交付物（API Key 可独立鉴权验收；SPI 可独立注册/解析/进程内调用验收；Proxy 可独立以 base_url 接入验收），故 **1 plan → 3 requirement**（与 roadmap §5「预计 requirement: 2–3」一致，取 3）。

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| AGENT_MG_REQ-003 | Agent API Key 生命周期（生成/校验/轮换/失效/过期） | [AGENT_MG_REQ-003_AGENT_API_KEY](../requirement/AGENT_MG_REQ-003_AGENT_API_KEY.md) | done |
| AGENT_RUNTIME_REQ-001 | AgentConnector SPI + registry + internal connector | [AGENT_RUNTIME_REQ-001_AGENT_CONNECTOR_SPI](../requirement/AGENT_RUNTIME_REQ-001_AGENT_CONNECTOR_SPI.md) | done |
| AGENT_RUNTIME_REQ-002 | LLM Proxy `/v1/chat/completions` 8 步流水线 | [AGENT_RUNTIME_REQ-002_LLM_PROXY](../requirement/AGENT_RUNTIME_REQ-002_LLM_PROXY.md) | done |

## 6. 关键影响点

- **后端**（`apps/agents`）：新增 `modules/connectors/`（SPI + registry + internal + llm-proxy controller/流水线）+ `modules/agent-api-keys/`（或并入 agents 模块）+ `schemas/agent-api-key.schema.ts`。
- **gateway**：新增 `/v1/*` 转发（现有 `@Controller('api')` 仅覆盖 `/api/*`），作为对外唯一入口转发 `/v1/chat/completions` 到 agents。
- **API**：`POST /v1/chat/completions`（对外，OpenAI-compatible，SSE）；Agent API Key 管理端点（`/api/agents/:id/api-keys`）。
- **数据库**：新增 `agent_api_keys` 集合。
- **测试**：8 步断言 + 流式透传 + 敌意 QA（伪造 usage / 无效 key / 超限告警不误报 / scope 不泄漏）。
- **文档**：`AGENT_MG` / `AGENT_RUNTIME` / `USAGE_BILLING` / `AGENT_MEMO` 追溯表 + roadmap §5。

## 7. 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| M2 单点故障（Proxy 是外部 agent 唯一 LLM 通路） | Proxy 挂 = 全部外部 agent 停摆 | 上线即带指标 + 告警 + runbook；降级回退 = 外部 agent 改回 base_url 手动回滚（CRITICAL #5） |
| 职级映射（D-032） | 模型路由需要 4 级 tier，`agent.schema` 仍是旧 3 级（`leadership/operations/temporary`） | M2 内新增「`roleId→roleCode→4 级`」映射助手（复用 M1 已落地 `RoleTier`，按 D-007），不阻塞完整 role-tier 迁移；完整迁移单独排期 |
| 记忆注入破坏 prefix cache | 成本上升 | 注入格式固定前缀 + 尾部动态（D-023），监控 `cacheReadTokens` 占比 |
| 额度统计口径 | 告警误报/漏报 | 复用 `UsageDailySnapshot` + `agent.cost.exceeded` 事件，与已有 `AGENT_DAILY_COST_BUDGET` 对齐，不重复建体系 |
| 依赖 | — | 依赖 M1（`memory-router.recall` 供第 5 步记忆注入 + 降级语义）；复用现有 `ProxyService`（3 适配器 + 流式）与 `ProvidersService`（渠道解密） |

## 8. 备注

- 本 sub-plan 不承载实现级细节（流水线服务方法签名、`agent_api_keys` 字段终态、埋点字段名），下沉到 requirement + development。
- M2 只落「零改造」的 **LLM Proxy 通路**；`POST /connectors/sessions` / `GET /context` / SDK 事件上报（四类事件 schema + 幂等）属 **M3**（`AGENT_CONNECTOR_PROTOCOL.MD` §6/§9 P2–P4）。
- 与 roadmap §4 依赖关系一致：M2 依赖 M1，为 M3（SDK 事件上报）与 M4（工作队列 + 评价/Skill）提供接入基座。
- 端点位置：`/v1/chat/completions` 实现在 `apps/agents`（复用 `ProxyService`/`memory-router`），gateway 作为对外唯一入口新增 `/v1/*` 转发——外部 agent 指向 gateway（`:3100`）。
