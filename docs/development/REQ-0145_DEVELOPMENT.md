# Development: REQ-0145_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0145_DEVELOPMENT |
| 关联 Requirement | [REQ-0145_ASSISTANT_LLM_PROTOCOL_PRIORITY](../requirement/REQ-0145_ASSISTANT_LLM_PROTOCOL_PRIORITY.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ASSISTANT_LLM_PROTOCOL_PRIORITY_PLAN](../plan/ASSISTANT_LLM_PROTOCOL_PRIORITY_PLAN.md)（PLAN-0265） |
| Agent Name | dsh |
| Agent Session | session-aad9c832-d00e-41bd-a94b-8df6a91ef747 |
| 开发日期 | 2026-11-26 |
| 状态 | 已完成 |

## 2. 实现摘要

把 Rock `cloud-llm-adapter` 从「relay 路由硬编码 `POST /v1/bots/{agentId}/chat/completions`」改为「按 agent 绑定渠道 `supportedProtocols` 优先级选择 wire 协议」，并补齐 harness → anthropic-messages / openai-responses 的请求翻译与对应 SSE 流式解析，使专属助理（及认领 bot thin-relay 会话）可按渠道协议优先出站。

- 优先级：`anthropic-messages > openai-responses > chat-completions`，未知/空兜底 `chat-completions`。
- `seagull-identity` 新增 `supportedProtocolsOf(agentBotId)`，供 adapter 按 agentId 解析渠道协议。

## 3. 代码改动点

### Rock（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/cloud-llm-adapter/src/adapter.ts` | 新增 `preferredWireProtocol()`（优先级 + 兜底）；`stream()` 按选中协议拼路径后缀并分支出站；新增 `buildResponsesBody` / `buildAnthropicBody` + harness→wire 翻译（`messageToResponsesInput` / `messagesToAnthropic` / `toolToResponses` / `toolToAnthropic`）；`parseSse` 改造为按协议分发 line handler，新增 `handleResponsesSseLine` / `handleAnthropicSseLine` |
| `packages/rock/cloud-llm-adapter/src/index.ts` | 注入 `resolveSupportedProtocols`（读 `seagullIdentity.supportedProtocolsOf`） |
| `packages/rock/cloud-llm-adapter/tests/wire-protocol.spec.ts` | 新增协议选择 + anthropic/responses 请求路由 + SSE 解析 + 兜底单测（5 例） |
| `packages/rock/seagull-identity/src/service.ts` | 新增 `supportedProtocolsOf(agentBotId)` |
| `packages/rock/seagull-identity/tests/seagull-identity.spec.ts` | 新增 `supportedProtocolsOf` 单测 |

### 后端（Seagull）

| 文件 | 改动说明 |
|------|----------|
| 无 | 本轮 REQ-0145 仅 Rock；anthropic `/messages` 入站属 REQ-0126（本轮一并补齐） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 复用既有 `supportedProtocols` 下发链路（REQ-0143），无 schema 变更 |

## 4. 验证结果

- [x] 单元测试通过（Rock cloud-llm-adapter 13 tests + seagull-identity 8 tests）
- [x] Lint / TypeCheck 通过（`tsc -b` cloud-llm-adapter + seagull-identity；oxlint 0 error）
- [ ] 功能验证（宿主机 Rock boot 端到端冒烟，需 seagull-cloud 路由 + 专属助理 agent 同步 + connector key，本次未做）
- 验证说明：协议选择优先级、anthropic/responses 请求翻译 + SSE 解析、chat-completions 兜底均由单测覆盖；未做真实 Rock 会话冒烟。

## 5. 踩坑记录

- **`noUncheckedIndexedAccess`**：`messages[index]` 返回 `RequestMessage | undefined`，`messagesToAnthropic` 内需显式判空后再访问 `message.role`。
- **oxlint**：`@stylistic(arrow-parens)`（单参数箭头函数无需括号）、`@stylistic(max-len)`（长方法签名需拆多行）、`typescript(no-unnecessary-condition)`（`toolCallId` 经 role 收窄后非空，去掉 `?? ''`）。
- **anthropic 流式 usage**：`message_start` 无法预知 `input_tokens`，Seagull 侧在 `message_delta` 补全 `{ input_tokens, output_tokens }`，Rock 侧从 `message_delta` 取全量 usage。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
