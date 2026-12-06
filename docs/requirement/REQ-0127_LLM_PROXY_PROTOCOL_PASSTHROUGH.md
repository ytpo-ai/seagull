# Requirement: REQ-0127_LLM_PROXY_PROTOCOL_PASSTHROUGH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0127 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-12-02 |

## 2. 需求描述

### 2.1 背景

Proxy 出站当前按 `Provider.type` 选 adapter，内部标准是 OpenAI chat 格式：入站 Responses / Anthropic 会先翻译成内部 chat（`responsesToChatRequest` / `anthropicToChatRequest`），出站再按渠道 adapter 序列化。这带来两类问题：

- **有损二次翻译**：`input_text`/`output_text`/`reasoning`/`tool_search_*` 等 Responses 专属字段在「Responses→chat→Responses」或「Responses→chat」中丢失或被错误透传（已发生 DeepSeek 422 `unknown variant 'input_text'`）。
- **入站协议 ≠ 上游协议时强行走 chat 翻译**，而非按协议直通。

决定改为**全协议直通**：入站协议与上游 endpoint 一致则**零翻译透传**；不再保留中间 chat 翻译层。

### 2.2 目标

1. 出站改按**入站 wire 协议**选上游 endpoint（`provider.endpoints[P_in]`，缺省回退 `type+baseUrl` 派生单协议端点），`P_in == P_out` 直通，零翻译。
2. 三种 wire 协议（`chat-completions` / `openai-responses` / `anthropic-messages`）各自直通上游，不经过内部 chat 归一化。
3. 注释掉中间翻译层的**调用入口**（`responsesToChatRequest` / `anthropicToChatRequest` 的调用点）；翻译函数本体保留，供回归与回退。

### 2.3 验收条件

- [ ] `Provider.type`（`openai-compatible/anthropic/gemini`）保持不变；出站路由由 `Provider.type` 改为按 `WireProtocol` 选端点（复用 `resolveProviderEndpoints`）。
- [ ] 入站 responses + 上游 responses endpoint → 直通（透传原始 `instructions`/`input`/`tools`，`input_text`/`output_text`/`function_call`/`function_call_output`/`reasoning` 等不重写）。
- [ ] 入站 anthropic + 上游 anthropic endpoint → 直通（透传原始 `system`/`messages`/`tools`）。
- [ ] 入站 chat-completions + 上游 chat-completions endpoint → 直通（现状已有，保持）。
- [ ] 流式：上游 SSE 按原协议逐行透传，不再转成 chat chunk 再转回。
- [ ] 非流式：上游原始响应体原样返回，不再解析成 chat 再序列化。
- [ ] 翻译入口（`responsesToChatRequest` / `anthropicToChatRequest` 调用）已注释；函数本体保留。
- [ ] 上游不支持该入站协议时，返回明确的「渠道不支持协议」错误，不再强行翻译。

## 3. 技术方案摘要

### 落地落点

- **`libs/contracts`**：`WireProtocol` / `ProviderEndpoints` / `resolveProviderEndpoints` 已具备（REQ-0124），复用。
- **`proxy/proxy.service.ts`**：新增 `passthrough(provider, protocol, rawBody, signal)`，按协议拼 URL/鉴权头并转发原始 body，返回原始上游响应（流式返回 body 流，非流式返回 text）。
- **`proxy/adapters/*`**：透传优先；`OpenAICompatibleAdapter`（chat 透传，现状）保留；`ResponsesAdapter` 保留但语义由「chat→responses」改为 raw 透传；`AnthropicAdapter`/`GeminiAdapter` 的 chat→native 翻译仅在非透传渠道回退时使用。
- **`connectors/llm-proxy/llm-proxy.service.ts`**：注释 `responsesToChatRequest` / `anthropicToChatRequest` 调用；新增按协议透传的 pipeline（鉴权→额度→路由，跳过 chat 格式的记忆注入）。
- **`connectors/llm-proxy/llm-proxy.controller.ts`**：流式直 pipe 上游 SSE；非流式直返上游 body。

### 影响范围

- **后端**：`proxy/proxy.service.ts`、`proxy/adapters/*`、`connectors/llm-proxy/llm-proxy.service.ts`、`connectors/llm-proxy/llm-proxy.controller.ts`。
- **API**：无新端点。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0127_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0040（上游 tools/tool_calls 支持）先补齐，否则工具往返翻译无上游能力。
- gemini 出站、chat-completions 入站→其他出站翻译留后续。
- **已落地（2026-12-02）**：`ProxyService.passthrough()`（按 `WireProtocol` 选端点 + 原样转发）；`LlmProxyService` 注释掉 `responsesToChatRequest`/`anthropicToChatRequest` 调用，新增直通流水线（鉴权/额度/路由保留）；`LlmProxyController` 三协议流式直 pipe、非流式直返。翻译函数本体保留供回退（`llm-proxy-anthropic.spec.ts` 回归通过）。
- **暂缓项（直通的代价）**：chat 格式的**记忆注入**（身份/skill/记忆）在直通路径下暂不执行（保留待后续按协议适配）；usage/session 落库已由 REQ-0128 恢复。

### 5.1 翻译链路保留与恢复方式（重要）

**保留未删（协议翻译代码本体）**：

- 请求侧翻译：`responsesToChatRequest` / `responsesToolsToChatTools` / `anthropicToChatRequest` / `anthropicMessageToChatMessages` / `anthropicToolsToChatTools` 等。
- 响应侧翻译：`chatResultToResponses` / `responsesUsageOf` / `chatResultToAnthropic` / `anthropicUsageOf` / `anthropicStopReason` / `chatCompletionsUsageOf` 等。
- 这些函数位于 `connectors/llm-proxy/llm-proxy.service.ts` 底部，`anthropicToChatRequest`/`chatResultToAnthropic` 仍被 `llm-proxy-anthropic.spec.ts` 回归。

**已停用（翻译入口逻辑，未删除，代码内已加 `[停用·翻译入口逻辑]` 标记）**：

- 旧 public 方法里的 `responsesToChatRequest(...)` / `anthropicToChatRequest(...)` 调用（已替换为直通）。
- 响应侧尾段：`streamResponsesWith` / `streamAnthropicWith` / `streamWith`。
- 旧请求流水线：`resolvePipeline` / `resolvePipelineByBotId` / `buildPipeline` / `injectContext` / `renderSkillBlock` / `renderIdentityBlock` / `renderMemoryBlock`。
- 旧 usage/session 落库：`recordUsage` / `beginProxyTurn` / `resolveSessionId` / `extractLastUserContent` / `computeCost` / `emitRoutedMetric` / `logInjectLatency` / `extractText` / `splitKeywords`。

**如需恢复翻译链路**（例如上游不再支持某协议的直通、或需重新启用 chat 格式记忆注入）：

1. 在 `LlmProxyService` 的 `completeResponses`/`completeForBotResponses`/`streamResponses`/`streamForBotResponses` 恢复 `responsesToChatRequest(body)` 调用；`completeForBotAnthropic`/`streamForBotAnthropic` 恢复 `anthropicToChatRequest(body)` 调用。
2. 把这些方法改回走 `resolvePipeline`/`resolvePipelineByBotId` → `completeResponsesWith`/`streamResponsesWith`/`completeAnthropicWith`/`streamAnthropicWith`（或 `completeWith`/`streamWith`）等旧尾段。
3. 直通路径（`resolvePassthroughPipeline`/`passthroughComplete`/`passthroughStream`/`beginPassthroughTurn`/`recordPassthroughResult`）可保留不动，二者可按路由条件共存。
