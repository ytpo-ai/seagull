# Plan: CONNECTOR_LLM_PROXY_RESPONSES_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient / LLM Proxy） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-16 |

## 2. 背景

外部 agent 工具的 LLM 通路现有两条 OpenAI-compatible 端点：`POST /v1/chat/completions`（agent key 直连）与 `POST /v1/bots/{agentBotId}/chat/completions`（Rock 中转，connector key 鉴权）。二者都实现的是 **Chat Completions API**。

但 Codex 0.153.4（DSH `subagent-codex` 捆绑版本，也即 Rock 委派 Codex 的实际执行引擎）**已移除 `wire_api = "chat"` 支持，只会说 Responses API**（`POST /v1/bots/{agentBotId}/responses`）。实测验证：

- connector key → employeeId → seat_claim ownership → 8 步流水线（`/chat/completions`）**已全通**；
- codex 指向 proxy 后调 `/responses` 得到 404，且显式 `wire_api = "chat"` 时 codex 直接拒绝加载（`wire_api = "chat" is no longer supported`）。

因此需要给 LLM Proxy 增加 **Responses API 端点**，让 Codex 也能走 Seagull 的鉴权/额度/记忆注入/路由/usage 回收链路。

前置：本 session 已修复 `internal-context.middleware.ts` 未放行 `/api/v1/bots/` 的缺漏（否则该端点被 401 `Missing internal user context` 拦截）。

## 3. 目标

1. 新增 Responses 端点：`POST /v1/bots/{agentBotId}/responses`（Rock 中转，connector key 鉴权）与 `POST /v1/responses`（agent key 直连）。
2. **复用现有 8 步流水线**（`resolvePipelineByBotId` / `resolvePipeline` → `buildPipeline` → `ProxyService`），只增加「Responses ↔ 内部 chat」的请求/响应翻译层。
3. **v2 范围：支持工具往返**——codex 的 `tools`（如 `exec_command`）透传上游、上游 tool call 翻译回 Responses `function_call` 输出项、接收 codex 回传的 `function_call_output` 输入项，形成完整 agentic 闭环。
4. Codex 0.153.4 端到端跑通（纯文本轮 + 工具轮）。

## 4. 执行步骤

1. [ ] 类型：新增 `llm-proxy-responses.types.ts`（`ResponsesRequest` / `ResponsesResponse` / SSE 事件类型），与 `llm-proxy.types.ts` 同目录。
2. [ ] 请求翻译 `responsesToMessages()`：`instructions`→system、`input`（`input_text` parts 拍平，`developer`→`system`）→messages、`tools`→内部 tools、`max_output_tokens`→maxTokens；忽略 `store`/`include`/`prompt_cache_key`/`client_metadata`/`tool_choice`/`parallel_tool_calls`/`reasoning`。
3. [ ] 响应翻译：非流式 `internalToResponses()`（`output` item + `usage` 映射 `input_tokens/output_tokens/total_tokens`）；流式 `responsesStreamEvents()`（`response.created → output_item.added → output_text.delta* → output_text.done → completed → [DONE]`，v2 增加 `response.function_call_arguments.delta/done`）。
4. [ ] Service：`completeForBotResponses()` / `streamForBotResponses()`（复用 `resolvePipelineByBotId` + `buildPipeline`）；v2 增加工具往返翻译（`function_call`/`function_call_output` ↔ chat `tool_calls`/`tool` role）。
5. [ ] Controller：`POST bots/:agentBotId/responses`（connector key 鉴权 + ownership 校验，抽公共 `resolveBotIdentity()` 与 `chatForBot` 共用）；`POST responses`（agent key）。
6. [ ] v2 上游工具支持：`ProxyService.chat/streamChat` 与 `OpenAICompatibleAdapter` 透传 `tools` + 解析 `tool_calls`（非流式 + 流式 delta）。
7. [ ] 测试 + 验证：翻译单测；curl 验证 `/responses` 返回合法 Responses 格式；codex 0.153.4 端到端（纯文本 + 工具）；回归 `/chat/completions` 不破。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-016 | Responses 端点基础（请求/响应翻译 + 流式，纯文本） | [CONNECTOR_REQ-016_LLM_PROXY_RESPONSES](../requirement/CONNECTOR_REQ-016_LLM_PROXY_RESPONSES.md) | draft |
| REQ-017 | Responses 工具往返（tools 透传 + tool call 输出 + 工具结果输入） | [CONNECTOR_REQ-017_RESPONSES_TOOL_ROUNDTRIP](../requirement/CONNECTOR_REQ-017_RESPONSES_TOOL_ROUNDTRIP.md) | draft |

## 6. 关键影响点

- **后端**：`llm-proxy.controller.ts` / `llm-proxy.service.ts` + 新 `llm-proxy-responses.types.ts`；v2 扩展 `proxy/proxy.service.ts` + `proxy/adapters/openai-compatible.adapter.ts`（tools + tool_calls）。
- **API**：新增 `POST /v1/bots/{agentBotId}/responses`（Rock 中转）+ `POST /v1/responses`（agent key 直连）。
- **数据库**：无新集合；复用 `agent_message.metadata.provenance` 溯源。
- **文档**：`AGENT_CONNECTOR_PROTOCOL.MD` §5、`ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD`、CONNECTOR feature 追溯表。

## 7. 风险与依赖

- **上游工具缺口**：当前 `ProxyService`/`OpenAICompatibleAdapter` 不传 `tools`、不解析 `tool_calls`（`StandardRequestBody.messages` 只有 `system/user/assistant`，`ChatResponse` 只取 `content`）。v2 必须先补上游工具能力，否则工具往返无法落地。
- **reasoning**：codex 请求带 `reasoning: {summary:"auto"}` + `include: ["reasoning.encrypted_content"]`，v2 暂不返回加密推理内容，codex 可无推理摘要运行。
- **流式 usage**：上游 `streamChat` 不返回 usage，`completed` 事件的 `usage` 需估算或置 0。
- **SSE 事件序**：Responses 流式事件序必须严格，否则 codex 解析失败。
- **role 映射**：Responses 的 `developer` role → chat 的 `system`（OpenAI-compatible 兼容）。
- **gateway 透传**：`/v1/*` 经 `gateway-v1` 全透传、`InternalContextMiddleware` 已放行 `/api/v1/bots/`，无需再改。

## 8. 备注

- 本 session 已修复 `internal-context.middleware.ts`（放行 `/api/v1/bots/`，未提交），应随本需求一并纳入提交。
- 验证用 connector key + agentBotId 已实测可用（agent `69a04a2574989e4972c4cbb9` / Coder-X，绑定 `deepseek-v4-flash`）。
