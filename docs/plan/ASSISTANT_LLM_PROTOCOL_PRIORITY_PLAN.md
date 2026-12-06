# Plan: ASSISTANT_LLM_PROTOCOL_PRIORITY_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0265 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e5ecafe7-4710-4286-bba7-28002a75735b |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-26 |

## 2. 背景

专属助理（`human-exclusive-assistant`）不绑定外部工具，其自身 agent loop 走 `seagull-cloud` 路由 → `cloud-llm-adapter`（Rock 侧 DSH LLM adapter）。该 adapter 目前**硬编码** `POST /v1/bots/{agentId}/chat/completions`，即「默认用 OpenAI Chat Completions 协议」。

而「bot 绑定渠道支持的协议类型」已由 REQ-0143 下发到 Rock（`AssistantRef.model.supportedProtocols` / `SeatClaim.model.supportedProtocols`，来源是渠道 `Provider.endpoints` 的 keys），只是 `cloud-llm-adapter` 尚未消费它。

目标：专属助理（及认领 bot 的 thin-relay 会话）的 LLM 路由**先检测绑定渠道支持的协议，再按 `anthropic-messages > openai-responses > chat-completions` 优先匹配**，并以对应 wire 格式 + 路径后缀出站。

## 3. 目标

1. Seagull 补齐 anthropic 入站（REQ-0126）：`POST /v1/bots/{agentBotId}/messages`（+ 可选 `POST /v1/messages`），使三套 wire 入站齐备。
2. Rock `cloud-llm-adapter` 协议感知：按 `agentId` 解析 `supportedProtocols`，按优先级选择协议，并做 harness → anthropic-messages / openai-responses / chat-completions 三套请求/流式翻译。
3. 全程透传优先：adapter 与 Proxy 之间按所选 wire 协议直通，Proxy 出站再按渠道 endpoints 路由/翻译（沿用既有流水线）。

## 4. 执行步骤

1. [x] **Seagull · 补齐 REQ-0126 翻译层**：`llm-proxy.service.ts` 实现 `anthropicToChatRequest()` / `chatResultToAnthropic()`，让已存在的 `llm-proxy-anthropic.spec.ts` 跑通。
2. [x] **Seagull · anthropic 入站 service + 路由**：新增 `completeForBotAnthropic()` / `streamForBotAnthropic()`（复用 `resolvePipelineByBotId` + `injectContext` + `proxyService.chat/streamChat`）；controller 新增 `bots/:agentBotId/messages` + `messages`；`LlmLogFailureMeta.wireProtocol` 纳入 `anthropic-messages`。
3. [x] **Rock · 协议选择 + supportedProtocols 解析**：`seagull-identity` 暴露按 `agentBotId` 解析 `supportedProtocols`；`cloud-llm-adapter` 新增 `preferredWireProtocol()`（anthropic-messages > openai-responses > chat-completions，未知/空兜底 chat-completions）。
4. [x] **Rock · cloud-llm-adapter 按协议出站**：`adapter.ts` 新增 harness→anthropic-messages / harness→openai-responses 请求翻译 + 对应 SSE 流式解析回 harness `StreamChunk`；按选中协议拼 `/messages` `/responses` `/chat/completions` 路径后缀。
5. [x] **测试与回归**：Seagull anthropic 翻译/入站单测 + 回归 `/chat/completions`、`/responses`；Rock 协议选择 + 三协议请求/流式翻译单测 + 回归现有 relay。（单测已过；Rock 端 e2e 冒烟未做，对应 REQ-0145 in-review）
6. [x] **文档与追溯**：更新 `LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD`、CONNECTOR feature 追溯表；REQ-0126 推进 + 新增 REQ-0145 登记 INDEX。
7. [x] **提交**：Seagull 与 Rock 分仓分别精确提交（`git add` 本次相关文件）。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0126 | Proxy 多协议入站（本轮补完 anthropic `/messages`） | [链接](../requirement/REQ-0126_LLM_PROXY_MULTI_PROTOCOL_INBOUND.md) | done |
| REQ-0145 | Rock cloud-llm-adapter 协议感知路由（检测 + 优先级 + 三协议翻译） | [链接](../requirement/REQ-0145_ASSISTANT_LLM_PROTOCOL_PRIORITY.md) | done |

## 6. 关键影响点

- **后端（Seagull）**：`llm-proxy.service.ts` / `llm-proxy.controller.ts`（anthropic 入站 + 翻译）。
- **Rock**：`cloud-llm-adapter`（协议选择 + 三协议翻译）、`seagull-identity`（supportedProtocols 解析）。
- **API**：新增 `POST /v1/bots/{agentBotId}/messages`（+ 可选 `POST /v1/messages`）。
- **数据库**：无新集合（复用 `agent_messages` + `llm_log`）。
- **文档**：`LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD`、CONNECTOR feature 追溯表、requirement INDEX。

## 7. 风险与依赖

- **翻译矩阵是重点**：anthropic `tool_use`/`tool_result` ↔ 内部 `tool_calls`/`tool` 双向映射（Seagull 侧 spec 已覆盖部分）；Rock 侧三协议翻译工作量大，需覆盖专属助理的 tool 调用（skill 检索 / bash）。
- **流式 SSE 事件序**：anthropic/responses 多阶段事件必须严格，否则 DSH 解析失败。
- **`max_tokens` 必填**：anthropic 入站解析需补默认值/校验。
- **依赖 REQ-0126 脚手架补齐**：`llm-proxy-anthropic.spec.ts` 当前 import 的函数未定义，属编译不过的半成品，需先实现再跑通。
- **跨仓库**：Seagull 与 Rock 各自存在其他 session 的未提交改动，按「精确 `git add` 本次相关文件」提交。

## 8. 备注

- 与 `LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN`（REQ-0124~0129）承接：本计划推进 REQ-0126 的 anthropic 入站 + 新增 REQ-0145 落地专属助理路由协议选择。
- 协议优先级排序以本 plan 为准：`anthropic-messages` 第一（对齐「链路主协议弃用 chat completions」的既定结论）。
