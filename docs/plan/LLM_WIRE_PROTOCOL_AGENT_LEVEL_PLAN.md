# Plan: LLM Wire 协议下放 agent bot + 端到端透传

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0256 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e5ecafe7-4710-4286-bba7-28002a75735b |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-23 |

## 2. 背景

chat completions 在「会话归属 + 单步骤用量收集」上缺原生能力（无状态、无会话 id、usage 需 `stream_options.include_usage` 且仅末 chunk 返回，多轮归属靠客户端）。决定：

- 链路主协议**弃用 chat completions**，默认 **anthropic-messages**。
- 协议**下放到 agent bot（Rock 端）**：每个 bot 按绑定工具能力选协议，如 Coder-X 绑定 Codex → `openai-responses`，Pi/Claude Code/DSH → `anthropic-messages`。
- **rock-llm-relay 不做翻译，按协议直接穿透**；翻译只发生在 Proxy 出站（协议不一致时）。
- 渠道（Provider）支持**「协议 → 上游 baseUrl」多组配置**。
- chat-completions 保留兜底，不彻底移除。

## 3. 目标

1. `WireProtocol` 枚举 + Provider 从单 `type`/`baseUrl` 演进为 `endpoints: { protocol → baseUrl }`。
2. agent bot 新增 `wireProtocol`（Rock 本地配置，默认 `anthropic-messages`），relay 按协议穿透，agent 显示支持的协议。
3. LLM Proxy 多协议入站（`anthropic-messages` 为主 + `openai-responses` + `chat-completions` 兜底）。
4. LLM Proxy 出站透传优先 + 最小翻译矩阵（anthropic ↔ responses）。
5. 会话/单步骤 usage 统一（按协议适配 usage 收集，替代 chat 无状态 usage）。

## 4. 执行步骤

1. [ ] **数据层**：`WireProtocol` 枚举 + `Provider.endpoints`（protocol → baseUrl）+ 存量渠道迁移（`type`+`baseUrl` → 默认协议 endpoint）。
2. [ ] **Rock 侧**：bot `wireProtocol`（默认 anthropic-messages）+ `rock-llm-relay` 按协议穿透（pathSuffix 识别协议，不翻译）+ agent 协议显示 + 部署时写工具 `wire_api`。
3. [ ] **Proxy 入站**：新增 `/v1/bots/{agentBotId}/messages` + `/v1/responses`（已有）+ `/v1/chat/completions`（兜底）三套入站解析，统一到 8 步流水线（鉴权→额度→记忆注入→路由→usage）。
4. [ ] **Proxy 出站**：按 `endpoints[protocol]` 选 baseUrl；`P_in == P_out` 直通，`P_in != P_out` 翻译（首版只做 anthropic ↔ responses）。
5. [ ] **usage/会话统一**：以 responses 的 `response_id`/`previous_response_id` 与 anthropic 的 per-request `usage` 为准，抽象「会话级 + 单步骤级 usage」模型，替换 chat 无状态 usage。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0124 | Wire 协议枚举 + Provider 多协议 endpoints（数据层 + 渠道 UI） | [REQ-0124_LLM_PROTOCOL_ENDPOINTS](../requirement/REQ-0124_LLM_PROTOCOL_ENDPOINTS.md) | done |
| REQ-0125 | agent bot wireProtocol + rock-llm-relay 协议透传 + 协议显示（Rock 侧） | [REQ-0125_AGENT_WIRE_PROTOCOL_RELAY](../requirement/REQ-0125_AGENT_WIRE_PROTOCOL_RELAY.md) | done |
| REQ-0126 | LLM Proxy 多协议入站（anthropic-messages/responses/chat 兜底 + 记忆注入适配） | [REQ-0126_LLM_PROXY_MULTI_PROTOCOL_INBOUND](../requirement/REQ-0126_LLM_PROXY_MULTI_PROTOCOL_INBOUND.md) | done |
| REQ-0127 | LLM Proxy 出站透传优先 + 翻译矩阵（anthropic ↔ responses） | [REQ-0127_LLM_PROXY_PROTOCOL_PASSTHROUGH](../requirement/REQ-0127_LLM_PROXY_PROTOCOL_PASSTHROUGH.md) | done |
| REQ-0128 | 会话/单步骤 usage 统一（按协议适配 usage 收集） | [REQ-0128_PROTOCOL_USAGE_SESSION](../requirement/REQ-0128_PROTOCOL_USAGE_SESSION.md) | done |
| REQ-0129 | 协议下放前端展示/选择 + 部署 skill 协议落地 | [REQ-0129_PROTOCOL_UI_DEPLOY](../requirement/REQ-0129_PROTOCOL_UI_DEPLOY.md) | done |

## 6. 关键影响点

- **后端**：`provider.schema`（type → endpoints）、`llm-proxy.controller/service`（多协议入站/出站）、`proxy/adapters/*`（透传 + 翻译）、usage 收集链路。
- **前端**：渠道管理页（按协议配 baseUrl）、Rock bot 管理页（选 `wireProtocol` + 显示支持协议）、agent 详情显示协议。
- **数据库**：`providers` collection 演进（`type`+`baseUrl` → `endpoints` map）；无新集合。
- **API**：新增 `/v1/bots/{agentBotId}/messages`；`/responses`（已有）收尾。
- **Rock（独立仓库）**：`rock-bot-manager`（bot 定义 + 协议显示）、`rock-llm-relay`（透传 + 协议识别）、`cloud-llm-adapter`（按协议转发）。
- **文档**：`AGENT_CONNECTOR_PROTOCOL.MD` §5、`ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD`、`LLM_WIRE_PROTOCOL_COMPARISON.MD`、`LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD`、CONNECTOR feature 追溯表。

## 7. 风险与依赖

- **翻译矩阵爆炸**：协议透传优先，首版只做 anthropic ↔ responses 一对翻译，gemini/chat 出站留后续。
- **记忆注入/工具往返逐协议适配**：Anthropic `tool_use`/`tool_result` 与 responses `function_call`/`function_call_output` 的双向映射是最大难点。
- **流式 SSE 分阶段事件**：anthropic/responses 多阶段事件逐协议解析。
- **存量兼容**：chat-completions 保留兜底，避免存量工具（agent key 直连）断裂。
- **上游工具能力缺口**：`ProxyService`/`OpenAICompatibleAdapter` 当前不传 `tools`、不解析 `tool_calls`（依赖 REQ-0040 先补齐）。

## 8. 备注

- 技术设计详见 [`LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD`](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD)。
- 协议差异基础参考 [`LLM_WIRE_PROTOCOL_COMPARISON.MD`](../technical/LLM_WIRE_PROTOCOL_COMPARISON.MD)。
- 与 `MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md`（渠道化改造）是演进关系：本 plan 在其 `Provider.type` 基础上，把「入站协议」下放到 agent bot、把渠道升级为多协议 endpoints。
