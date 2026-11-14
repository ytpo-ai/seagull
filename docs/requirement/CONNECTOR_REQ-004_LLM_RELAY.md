# Requirement: CONNECTOR_REQ-004_LLM_RELAY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-004 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorGateway / 认领模型） |
| 所属 Plan | [SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

M2 起「外部 agent 零改造接入」的 LLM 通路是：外部工具 base_url **直连** Seagull 云端 LLM Proxy（AgentApiKey 鉴权）。这个直连模式有两点缺口：

1. **LLM 链路无溯源/认领校验**：AgentApiKey 只能解析到 `agentId`（bot），解析不出 `employeeId`（员工）；认领模型（D-033）无法在 LLM 链路上强制「只有认领者能以该 bot 身份调 LLM」。
2. **AgentApiKey 暴露给每个本地工具**：Codex/Pi 各自配置里都要写 agent 级长期 key，泄露面大。

经用户决策：**先实现中转**，即外部工具的 LLM 调用改为 `base_url → Rock 内网转发端点 → Seagull`，把溯源（`agentBotId`/`employeeId`/`connectorClientId`/`relayed`）在 Rock 这一层统一注入，云端据此做认领校验（认领校验的完整落地依赖 REQ-002 `seat_claims`）。

### 2.2 目标

1. **Rock 内网转发端点**：`rock-llm-relay` 插件，提供 OpenAI-compatible 端点，按**每 bot 独立 base_url 路径**（`/v1/bots/{agentBotId}/chat/completions`）识别 agent bot。
2. **溯源注入**：Rock 转发时注入 `agentBotId` + 认领员工 `employeeId` + `connectorClientId` + `relayed=true`。
3. **统一鉴权**：外部工具不再持有云端 AgentApiKey，由 Rock 统一持有。
4. **云端 LLM Proxy 接受溯源**：`/v1/chat/completions` 读取溯源 header/字段并落库（`agent_message.metadata`）。

### 2.3 验收条件

- [ ] `rock-llm-relay` 端点能按 `/v1/bots/{agentBotId}/chat/completions` 解析 agentBotId，并流式转发到云端。
- [ ] 转发出站请求带溯源（`employeeId`/`connectorClientId`/`relayed`/`agentBotId`）。
- [ ] 云端 LLM Proxy 接受并记录溯源字段（`agent_message.metadata.provenance`）。
- [ ] 相关测试通过；`CONNECTOR` 追溯表登记。

## 3. 技术方案摘要

- **Rock 侧 `rock-llm-relay`**：`http` 模块起本地服务（`127.0.0.1`，可配端口）；`POST /v1/bots/{agentBotId}/chat/completions` → 查 `seagull-identity` 认领 → 追加溯源 header → 转发 `${cloudBaseUrl}/v1/chat/completions` → SSE 透传回外部工具。
- **Seagull 侧 LLM Proxy**：`LlmProxyController` 读取溯源 header，透传到 `LlmProxyService`，写入 `agent_message.metadata.provenance`。
- **身份映射（已定案）**：每 bot 独立 base_url 路径，`/v1/bots/{agentBotId}`，外部工具 spawn 时由 Rock 配置该 base_url。
- 详见 [ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD](../technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD)。

### 影响范围

- **Rock（`workspace/rock`）**：新增 `packages/rock/rock-llm-relay/`（转发端点 + 溯源注入）。
- **后端（seagull）**：`llm-proxy.controller.ts` + `llm-proxy.service.ts` 接受并记录溯源。
- **数据库**：`agent_message.metadata` 增加 `provenance` 字段（不新增集合）。
- **API**：Rock 内网 `/v1/bots/{agentBotId}/chat/completions`（本地）；云端 `/v1/chat/completions` 扩展溯源 header。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-004_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **依赖**：云端认领校验（`seat_claims[agentId]==employeeId`）依赖 REQ-002 的 `seat_claims` 集合；本需求先落「溯源管道」，认领校验在 REQ-002 落地后补齐。
- **约束**：中转引入多一跳 + Rock 单点（127.0.0.1 回环，延迟可忽略）；外部工具 spawn 时需按 bot 配置 base_url。
- **风险**：外部工具（Codex）的 `wire_api` 需为 `chat`（`/chat/completions`），`responses` API 路径后续扩展。
