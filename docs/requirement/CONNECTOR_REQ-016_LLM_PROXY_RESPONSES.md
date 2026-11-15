# Requirement: CONNECTOR_REQ-016_LLM_PROXY_RESPONSES

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-016 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient / LLM Proxy） |
| 所属 Plan | [CONNECTOR_LLM_PROXY_RESPONSES_PLAN](../plan/CONNECTOR_LLM_PROXY_RESPONSES_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-16 |
| 最后更新 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

Codex 0.153.4 只支持 Responses API（`/responses`），而 Seagull LLM Proxy 只实现 Chat Completions（`/chat/completions`）。需要新增 Responses 端点作为基础层，让 Codex 能以 Seagull agent 身份走 LLM Proxy 的 8 步流水线（鉴权→渠道→额度→记忆注入→模型路由→转发上游→usage 回收）。

### 2.2 目标

1. 新增 `POST /v1/bots/{agentBotId}/responses`（Rock 中转，connector key 鉴权）与 `POST /v1/responses`（agent key 直连）。
2. 复用现有 `resolvePipelineByBotId` / `resolvePipeline` + `buildPipeline` + `ProxyService`，仅新增「Responses ↔ 内部 chat」的请求/响应翻译层。
3. 纯文本轮闭环：codex 纯文本任务（问天气/解释代码）可经 proxy 正常返回。

### 2.3 验收条件

- [ ] `/v1/bots/{agentBotId}/responses` 用 connector key 鉴权，错误 key 返回 401、非本人 bot 返回 403（与 `/chat/completions` 一致）。
- [ ] 请求翻译：`instructions`→system、`input`（`input_text` 拍平，`developer`→`system`）→messages、`max_output_tokens`→maxTokens；忽略 Responses 专属字段。
- [ ] 非流式响应为合法 Responses 格式（`object:"response"` + `output` item + `usage`）。
- [ ] 流式响应 SSE 事件序正确（`response.created → output_item.added → output_text.delta* → output_text.done → completed → [DONE]`）。
- [ ] codex 0.153.4 纯文本任务端到端跑通（不再 404）。
- [ ] `/chat/completions` 既有端点回归不破。

## 3. 技术方案摘要

- 新增 `llm-proxy-responses.types.ts`（`ResponsesRequest` / `ResponsesResponse` / SSE 事件类型）。
- 翻译函数：`responsesToMessages()`（请求）、`internalToResponses()`（非流式响应）、`responsesStreamEvents()`（流式 SSE）。
- `LlmProxyService` 增加 `completeForBotResponses()` / `streamForBotResponses()`，复用 `resolvePipelineByBotId` + `buildPipeline`，只换进出翻译。
- `LlmProxyController` 增加 `POST bots/:agentBotId/responses`，抽取公共 `resolveBotIdentity()`（与 `chatForBot` 共用 connector key 鉴权 + ownership 校验）。
- 详见 [AGENT_CONNECTOR_PROTOCOL.MD](../technical/AGENT_CONNECTOR_PROTOCOL.MD) §5 与 plan 文档。

### 影响范围

- **后端**：`llm-proxy.controller.ts` / `llm-proxy.service.ts` + 新 `llm-proxy-responses.types.ts`。
- **前端**：无。
- **数据库**：无新集合；复用 `agent_message.metadata.provenance`。
- **API**：新增 `POST /v1/bots/{agentBotId}/responses`、`POST /v1/responses`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-016_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **依赖**：上游 `ProxyService` 纯文本调用已就绪（无需改动）；工具能力见 REQ-017。
- **风险**：`developer` role 需映射 `system`；流式 `usage` 上游不返回，`completed` 事件 usage 需估算或置 0。
- **约束**：Responses 流式事件序必须严格，否则 codex 解析失败。
