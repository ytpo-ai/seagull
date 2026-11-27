# LLM Wire API 协议对比（OpenAI Chat Completions / Anthropic Messages / Gemini / OpenAI Responses）

> 范围：四类 LLM wire API 协议族的差异，供「外部工具接入」「LLM Proxy 协议适配」「agent bot 协议选择」做设计依据。
> 日期：2026-11-23
> 关联：`LLM_PROXY_ROUTING_AND_QUOTA.MD`（路由/额度）· `AGENT_CONNECTOR_PROTOCOL.MD`（LLM 通路）· `MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md`（渠道化 + 代理层）· `CONNECTOR_LLM_PROXY_RESPONSES_PLAN.md`（Responses 端点）

---

## 0. 一句话结论

四类协议在「**消息结构、system 位置、工具调用、鉴权、流式事件、状态续接**」六个维度互不兼容。其中 OpenAI Chat Completions 是事实标准（各厂商「OpenAI 兼容」均指它）；Anthropic Messages 差异在 system 顶层 + content 块数组；Gemini 在 contents/parts + systemInstruction；OpenAI Responses 则是 OpenAI 新一代「有状态 + items 模型 + 内建工具」的统一 API，是 chat completions 的演进而非别名。

---

## 1. 总览

| 维度 | OpenAI Chat Completions | Anthropic Messages | Gemini (generateContent) | OpenAI Responses |
|---|---|---|---|---|
| 端点 | `POST /v1/chat/completions` | `POST /v1/messages` | `POST /v1beta/models/{model}:generateContent` | `POST /v1/responses` |
| 鉴权 | `Authorization: Bearer` | `x-api-key` + `anthropic-version` | `x-goog-api-key`（或 OAuth） | `Authorization: Bearer` |
| system 位置 | `messages` 里 `role:"system"` | **顶层 `system` 字段** | **顶层 `systemInstruction` 字段** | **顶层 `instructions` 字段** |
| 消息载体 | `messages: [{role, content}]`，content 为字符串或多模态数组 | `messages: [{role, content:[...块]}]`，content **永远是 typed blocks 数组** | `contents: [{role:"user"/"model", parts:[...]}]` | `input`（字符串或 items 数组） |
| 工具定义 | `tools:[{type:"function", function:{name,description,parameters}}]` | `tools:[{name, description, input_schema}]`（JSON Schema 直挂，无 `function` 包裹） | `tools:[{functionDeclarations:[{name,description,parameters}]}]` | `tools:[{type:"function", name, description, parameters}]` |
| 工具调用回填 | assistant 消息 `tool_calls[]` + `role:"tool"` 消息 | `tool_use` / `tool_result` content 块（`tool_use_id` 配对） | `functionCall` / `functionResponse` part | `function_call` / `function_call_output` **item**（`call_id` 配对） |
| `max_tokens` | 可选 | **必填** | 可选（`maxOutputTokens`） | 可选（`max_output_tokens`） |
| 流式 | SSE `data: {choices:[{delta:{...}}]}` + `data: [DONE]` | SSE 分阶段 `message_start`/`content_block_*`/`message_delta`/`message_stop` | SSE `data: {candidates:[{content:{parts:[...]}}]}` | SSE 分阶段 `response.*`/`output_item.added`/`output_text.delta`/`response.completed` |

---

## 2. 关键差异

### 2.1 消息/内容结构（最大分水岭）

- **OpenAI Chat**：`content` 是「字符串 或 多模态数组」，system 只是普通 `role`。
- **Anthropic**：`content` **永远是数组**，每个元素是带 `type` 的块（`text`/`image`/`tool_use`/`tool_result`/`thinking`），system 提到顶层——与 OpenAI 最不兼容的点。
- **Gemini**：`parts` 数组（`text`/`inlineData`/`fileData`/`functionCall`/`functionResponse`），role 只有 `user`/`model`（无 system role，用 `systemInstruction`）。
- **Responses**：把「消息、工具调用、工具结果、思考」统一成 **items 序列**（`message`/`function_call`/`function_call_output`/`reasoning`/`computer_call`…）。

### 2.2 工具调用语义

- OpenAI Chat：`tool_calls`（assistant）+ `role:"tool"` 回填，多轮靠客户端拼 history。
- Anthropic：`tool_use.id` ↔ `tool_result.tool_use_id` 精确配对。
- Gemini：`functionCall`/`functionResponse` 直接作为 part 出现在 `contents`。
- Responses：`call_id` 关联，服务端可保持状态。

### 2.3 状态/续接（Responses 独有）

Chat Completions / Anthropic / Gemini 均**无状态**，多轮靠客户端重发完整 history。**Responses** 有 `previous_response_id` + `store:true`（服务端保留状态），且内置 web search / file search / computer use / structured output（`text.format`）。

### 2.4 流式事件互不兼容

四者 SSE 事件名与 JSON 结构完全不同。Anthropic / Responses 是**多阶段事件**（message/content block/output item 粒度），OpenAI Chat / Gemini 是**增量 delta** 粒度。统一代理必须分别解析。

---

## 3. 与本项目的映射

- **内部标准 = OpenAI chat completions 格式**：`proxy/adapters/adapter.interface.ts` 的 `StandardRequestBody` / `StandardChatMessage` / `ChatResponse` 均以 OpenAI 格式为内部标准；`tool_calls` 统一用 OpenAI `function` 结构。
- **出站协议适配**：`Provider.type` = `openai-compatible / anthropic / gemini`（单值），adapter 工厂（`OpenAICompatibleAdapter` / `AnthropicAdapter` / `GeminiAdapter`）把内部标准翻译为上游 native 协议。
- **入站 wire 协议**：LLM Proxy 主通路是 OpenAI-compatible `/v1/chat/completions`（agent key 直连 + `/v1/bots/{agentBotId}/chat/completions` Rock 中转），已补 Responses 变体（`/v1/responses` + `/v1/bots/{agentBotId}/responses`，REQ-0039/REQ-0040，因 Codex 0.153.4 移除 `wire_api="chat"`）。
- **外部工具约束**：外部工具 `base_url` 指向 `rock-llm-relay`（`/v1/bots/{agentBotId}`），D-034 原要求 `wire_api` 为 `chat`；Codex 新版本只讲 Responses，故 Responses 端点已补上。Anthropic Messages / Gemini 原生格式当前**不进 Proxy 主链路**。
