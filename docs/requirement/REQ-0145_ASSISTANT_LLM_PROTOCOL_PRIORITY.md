# Requirement: REQ-0145_ASSISTANT_LLM_PROTOCOL_PRIORITY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0145 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ASSISTANT_LLM_PROTOCOL_PRIORITY_PLAN](../plan/ASSISTANT_LLM_PROTOCOL_PRIORITY_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-aad9c832-d00e-41bd-a94b-8df6a91ef747 |
| 状态 | in-review |
| 创建日期 | 2026-11-26 |
| 最后更新 | 2026-11-26 |

## 2. 需求描述

### 2.1 背景

专属助理（`human-exclusive-assistant`）不绑定外部工具，自身 agent loop 走 `seagull-cloud` → `cloud-llm-adapter`，当前**硬编码** `POST /v1/bots/{agentId}/chat/completions`（默认 OpenAI Chat Completions）。

REQ-0143 已把「bot 绑定渠道支持的协议类型」下发到 Rock（`AssistantRef.model.supportedProtocols` / `SeatClaim.model.supportedProtocols`），但 `cloud-llm-adapter` 未消费。

### 2.2 目标

让 `cloud-llm-adapter` 在 `relay` 路由下按 `agentId` 解析绑定渠道的 `supportedProtocols`，按优先级选择 wire 协议，并以对应 wire 格式出站：

- 优先级：`anthropic-messages` > `openai-responses` > `chat-completions`。
- 路径后缀：`/messages` / `/responses` / `/chat/completions`。
- 未知/空 `supportedProtocols` 兜底 `chat-completions`。

### 2.3 验收条件

- [ ] `cloud-llm-adapter` 能从 `seagullIdentity` 按 `agentId` 解析到该 bot 的 `supportedProtocols`。
- [ ] 协议优先级 `anthropic-messages > openai-responses > chat-completions` 生效，未知/空兜底 `chat-completions`。
- [ ] harness 请求能翻译为 anthropic-messages / openai-responses / chat-completions 三种 wire 格式，并路由到对应路径后缀。
- [ ] anthropic SSE 与 responses SSE 流式响应能解析回 harness `StreamChunk`（text / tool-call / usage / finish）。
- [ ] 回归：既有 `/chat/completions` 行为不破（兜底路径）。
- [ ] 单测覆盖协议选择 + 三协议请求/流式翻译 + 兜底。

## 3. 技术方案摘要

详见 [技术设计](../technical/LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD) §2/§3。

- **数据流**：`seagullIdentity.getAssistants()/getClaims()` → `model.supportedProtocols` → `preferredWireProtocol()` → adapter 出站 wire 格式 + pathSuffix → Seagull LLM Proxy（对应入站端点）。
- **协议选择**：`preferredWireProtocol(supported)` 用固定优先级数组 `['anthropic-messages', 'openai-responses', 'chat-completions']` 取第一个命中项，兜底 `chat-completions`。
- **翻译**：adapter 内新增 harness `GenerateOptions` → 各 wire 请求体的转换 + 各 wire 流式事件 → harness `StreamChunk` 的反向解析（chat-completions 已有，本轮补 anthropic / responses）。

### 影响范围

- **后端（Seagull）**：无（本轮 REQ-0145 仅 Rock；anthropic 入站属 REQ-0126）。
- **Rock**：`cloud-llm-adapter/src/adapter.ts`（协议选择 + 三协议翻译）、`cloud-llm-adapter/src/index.ts`（注入 supportedProtocols 解析）、`seagull-identity`（暴露 `supportedProtocolsOf`）。
- **数据库**：无。
- **API**：无新增（复用 Seagull `/v1/bots/{agentBotId}/{messages|responses|chat/completions}`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0145_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0126（anthropic `/messages` 入站）本轮一并补齐，否则「anthropic-messages 第一优先级」在 Seagull 侧无对应入站端点。
- Rock 为独立 git 仓库，需与 Seagull 主仓库分开提交。
- 协议选择仅针对 `relay` 路由（专属助理 / 认领 bot）；非 relay 的自定义 provider 路由维持原 chat-completions 出站不变。
