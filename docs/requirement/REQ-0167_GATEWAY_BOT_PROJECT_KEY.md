# Requirement: REQ-0167_GATEWAY_BOT_PROJECT_KEY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0167 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

网关 `GatewayAuthGuard` 现只认 `sk-proj-*`（project key）与员工 JWT，**不认 `sk-agent-*`**（bot key 目前只在 agents 服务 `/v1/*` 自鉴权）。工具调用要统一经网关，网关必须同时支持 bot key 与 project key。

### 2.2 目标

网关工具调用鉴权支持 **`sk-agent-*`（bot，首选）** 与 **`sk-proj-*`（project，备选）** 双凭证；`sk-agent-*` 透传给 agents 解析，并转发 agent 上下文给下游。

### 2.3 验收条件

- [ ] 网关识别 `sk-agent-*` 前缀并透传给 agents（复用 `resolveAgentByKey`）。
- [ ] 网关转发 `x-agent-api-key-context`（agentId / keyId）给下游 agents。
- [ ] `sk-proj-*` 既有行为（`x-project-api-key-context`）保持不变。
- [ ] bot key / project key 前缀分派正确，无优先级冲突（bot 首选是接入约定，非代码优先级）。

## 3. 技术方案摘要

- `gateway-auth.guard.ts`：新增 `sk-agent-*` 分支（透传 Bearer，不自行解析，避免网关挂 agent_api_keys DB 模型）。
- `gateway-proxy.service.ts`：转发 `x-agent-api-key-context` 头（由 agents 解析后回填，或网关透传 Bearer 由 agents 解析）。
- 下游 agents 的 `InternalContextMiddleware` / 工具 guard 消费 agent context（见 REQ-0168）。

### 影响范围

- **后端**：`gateway-auth.guard.ts`、`gateway-proxy.service.ts`。
- **API**：工具调用经网关的鉴权分支（新增 `sk-agent-*`）。
- **数据库**：无（网关不新增 DB 模型）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0167_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 「透传解析」依赖 agents 服务能拿到 `sk-agent-*` 明文做 `resolveAgentByKey`（与 REQ-0166 的 AES 可逆存储解耦：鉴权只需指纹查表）。
- 若透传 Bearer 不可行（网关剥 token），改为网关直查 `agent_api_keys`，需在开发时确认。
