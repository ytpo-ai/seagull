# Requirement: AGENT_RUNTIME_REQ-002_LLM_PROXY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_RUNTIME_REQ-002 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（运行时）· [USAGE_BILLING](../feature/USAGE_BILLING.md)（额度）· [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆注入） |
| 所属 Plan | [SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN](../plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

外部 agent 工具零改造接入的核心通路是 **LLM Proxy**：把 `base_url` 指向 Seagull、`api_key` 填入 agent key，即可用 Seagull 的渠道/记忆/额度/路由（D-001/D-003/D-021/D-022/D-023）。本需求落地 `POST /v1/chat/completions` 对外端点 + 8 步流水线，复用现有 `ProxyService`（3 适配器 + 流式）、`ProvidersService`（渠道解密）、`MemoryRouterService`（recall + 降级）、`UsageDailySnapshot`（额度）。

### 2.2 目标

落地 8 步流水线（`AGENT_CONNECTOR_PROTOCOL.MD` §5.3）：

1. **鉴权**：`agent-api-key` → agentId（REQ-003 `resolveAgentByKey`）。
2. **渠道解析**：agent 的 `model.providerId` → `Provider`（解密 apiKey，`ProvidersService.getProviderWithKey`）。
3. **额度校验**：查 agent 日/月 cost 快照 → 超限写 `agent.cost.exceeded` 告警（B5/D-021，只告警不阻断）。
4. **记忆注入**：`MemoryRouterService.recall` → 固定前缀拼 system message（D-023）；degraded → 只注入身份内核（M1 降级语义）。
5. **模型路由**：`resolveRoleTier` + scenario → 3 档 → 取模型（D-022，`allowOverride`）。
6. **转发上游**：复用 `ProxyService`（openai-compatible/anthropic/gemini，流式/非流式）。
7. **usage 回收**：tokens + cost → `agent_messages` + usage 聚合（复用现有 `ModelService` 成本口径）。
8. **可观测**：埋点（鉴权失败率、额度命中、`llm.routed`、上游错误、注入延迟）+ 告警 + runbook（CRITICAL #5）。

### 2.3 验收条件

- [ ] `POST /v1/chat/completions` 端点可用（OpenAI-compatible 请求/响应，SSE 流式透传）。
- [ ] 8 步断言：无效 key → 401；禁用/过期 key → 401；超限 → 请求仍放行 + `agent.cost.exceeded` 告警；记忆注入后 system message 含固定前缀块；路由结果符合 tier+scenario 档位。
- [ ] 记忆降级：`recall` 超时 → 只注入身份内核 + `memory_degraded` 标注，run 不失败（M1 语义复用）。
- [ ] usage 回收：调用后 `agent_messages` 落 tokens + cost。
- [ ] 敌意 QA：伪造 usage 不生效、无效 key 拒绝、超限告警不误报、scope 不泄漏。
- [ ] gateway `/v1/*` 转发到 agents 可用；可观测埋点 + runbook 落盘。
- [ ] 相关测试通过；`AGENT_RUNTIME` / `USAGE_BILLING` / `AGENT_MEMO` 追溯表已登记；roadmap §5 M2 状态更新。

## 3. 技术方案摘要

- **端点**：`apps/agents/src/modules/connectors/llm-proxy.controller.ts`（`POST /v1/chat/completions`）+ `llm-proxy.service.ts`（8 步流水线编排）+ 注册进 `connectors.module.ts`。
- **gateway 转发**：`apps/gateway` 新增 `/v1/*` 控制器或扩展 `resolveTarget`，转发 `/v1/chat/completions` 到 `AGENTS_SERVICE_URL`（对外唯一入口 `:3100`）。
- **流水线**：`llm-proxy.service` 串起 `AgentApiKeyService` / `ProvidersService` / `UsageDailySnapshot` + `MemoryRouterService` / `ProxyService`；沿用 `LLM_PROXY_ROUTING_AND_QUOTA.MD` §2（额度）/§3（档位表）/§4（注入格式）。
- **注入格式**：固定前缀块（`[记忆·身份内核 vN]` + 相关经验）+ 尾部动态，保证 prefix cache（D-023）。
- **额度**：复用 `UsageDailySnapshot` 日/月 cost + `agent.cost.exceeded` message-center 事件（与 `AGENT_DAILY_COST_BUDGET` 对齐）。
- **可观测**：埋点字段（`proxy.auth.failed` / `proxy.quota.exceeded` / `llm.routed` / `proxy.upstream.error` / `memory.inject.latency`）+ message-center `system_alert`；runbook 记录降级回退（外部 agent 改回 base_url）。

### 影响范围

- **后端**：`apps/agents/src/modules/connectors/`（llm-proxy controller/service）+ `apps/gateway/src/`（`/v1/*` 转发）。
- **前端**：无。
- **数据库**：`agent_messages` 开始承载 Proxy 调用 usage；复用 `agent_api_keys` / `agent_usage_daily_snapshots`。
- **API**：`POST /v1/chat/completions`（对外）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_RUNTIME_REQ-002_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **风险**：Proxy 单点故障 → 指标 + 告警 + runbook + 手动回滚；prefix cache 破坏 → 固定前缀 + 监控 `cacheReadTokens`；额度口径 → 复用现有快照避免误报。
- **边界**：本需求只做 LLM Proxy 通路；`/connectors/sessions` + SDK 事件上报留 M3；`anthropic`/`gemini` 外部协议首版以 openai-compatible 为主，3 适配器复用不改造。
- **依赖**：REQ-003（鉴权）+ REQ-004（内建路径）+ M1（`MemoryRouterService`）；复用 `ProxyService` / `ProvidersService` / `UsageDailySnapshot`。
