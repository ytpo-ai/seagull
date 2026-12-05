# Development: REQ-0039_LLM_PROXY_RESPONSES

> 日期：2026-11-16
> Requirement：[REQ-0039](../requirement/REQ-0039_LLM_PROXY_RESPONSES.md)
> Plan：[CONNECTOR_LLM_PROXY_RESPONSES_PLAN](../plan/CONNECTOR_LLM_PROXY_RESPONSES_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0039_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

LLM Proxy 新增 Responses API 端点，复用既有 8 步流水线（connector key 鉴权 → seat_claim ownership → 渠道解析 → 额度 → 记忆注入 → 模型路由 → 上游转发 → usage 回收），只增加「Responses ↔ 内部 chat」的请求/响应翻译层，让 Codex 0.153.4（只支持 `/responses`）能走 Seagull LLM Proxy。

| 交付物 | 位置 | 状态 |
|---|---|---|
| Responses 类型 | `apps/agents/src/modules/connectors/llm-proxy/llm-proxy-responses.types.ts`（新增） | ✅ |
| 请求/响应翻译 | `llm-proxy.service.ts`（`responsesToChatRequest` / `chatResultToResponses` / `responsesUsageOf` 等） | ✅ |
| 端点 `POST /v1/responses` + `POST /v1/bots/{agentBotId}/responses` | `llm-proxy.controller.ts` | ✅ |
| 中间件放行 `/api/v1/bots/` | `security/internal-context.middleware.ts` | ✅ |
| gateway 放行 `/v1/bots/{id}/responses` 的 SSE 流式与超时 | `apps/gateway/src/gateway-proxy.service.ts` | ✅ |
| 流式 usage 修复（`stream_options.include_usage` + 消费返回值） | `proxy/proxy.service.ts` + `llm-proxy.service.ts` | ✅ |

## 2. 关键代码改动

- **`llm-proxy-responses.types.ts`**：定义 `ResponsesRequest/Response/StreamEvent`、`input/output` 项（`message`/`function_call`/`function_call_output`）、`ResponsesTool`、`ResponsesUsage`。
- **请求翻译 `responsesToChatRequest`**：`instructions`→system、`input`（`input_text` 拍平、`developer`→`system`）→messages、`max_output_tokens`→maxTokens；忽略 `store/include/prompt_cache_key/client_metadata`。
- **响应翻译**：非流式 `chatResultToResponses`（`output` 项含 `status`/`annotations` + `usage` 映射 `input_tokens/output_tokens/total_tokens`）；流式 `streamResponsesWith`（`response.created → output_item.added → output_text.delta* → output_text.done → output_item.done → completed → [DONE]`，SSE 带 `event:` 行）。
- **`LlmProxyController`**：抽公共 `resolveConnectorIdentity()`（与 `chatForBot` 共用），新增 `handleResponsesStream()`。
- **流式 usage**：`proxy.service.ts` 的 `streamChat` body 加 `stream_options: { include_usage: true }`；`streamWith` 消费 `streamChat` 返回值 `result.usage`。

## 3. 验证

- `pnpm run build:agents` / `build:gateway` 通过；`eslint`（改动文件）0 错误。
- `llm-proxy.service.spec.ts` 9/9（含 Responses 工具翻译回归）。
- curl：`/v1/bots/{id}/responses` 非流式/流式返回合法 Responses 格式（含真实 usage）；错误 bot 返回 403 `does not own bot`。
- codex 0.153.4 纯文本轮端到端跑通（回复正常，带 usage）。

## 4. 提交

- seagull：`d0fff29` feat(backend): LLM Proxy 新增 Responses API 端点支持 Codex 接入。

## 5. 阻塞项 / 待办

- 工具往返（`function_call`/`function_call_output`）见 REQ-017。
- codex 期望的 `reasoning.encrypted_content` 暂不返回（defer），codex 可无推理摘要运行。
- 完整「thin-relay → codex 委派」链路（任务分发最后一环）未跑通，见 [CONNECTOR_TASK_DISTRIBUTION_DEBUGGING](../fix/2026-11-16-connector-task-distribution-debugging.md)。
