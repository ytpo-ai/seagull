# LLM Wire 协议下放 agent bot + 端到端透传（技术设计）

> 版本：v1（设计稿）
> 日期：2026-11-23
> 关联 plan：`docs/plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md`
> 关联：`LLM_WIRE_PROTOCOL_COMPARISON.MD`（四协议差异）· `AGENT_CONNECTOR_PROTOCOL.MD`（LLM 通路）· `MODEL_CHANNEL_ARCHITECTURE_REFACTOR_PLAN.md`（渠道化）

---

## 0. 结论

弃用「内部标准 = OpenAI chat completions」这一中间翻译层，改为**端到端协议透传**：

```
外部工具 --P--> rock-llm-relay --P--> LLM Proxy --(P 透传优先，必要时翻译)--> 上游(P 对应 baseUrl)
P ∈ { anthropic-messages(默认), openai-responses, chat-completions(兜底) }
```

- 协议由 **agent bot 决定**（Rock 本地配置，默认 `anthropic-messages`）。
- **rock-llm-relay 不做翻译**，按 pathSuffix 识别协议后穿透（只注入溯源 header）。
- 翻译只发生在 **LLM Proxy 出站**，且仅当 `P_in != P_out` 时。

---

## 1. 数据模型 / Schema

### 1.1 WireProtocol 枚举

```ts
type WireProtocol = 'anthropic-messages' | 'openai-responses' | 'chat-completions'
```

| 协议 | 入站路径后缀 | 说明 |
|---|---|---|
| `anthropic-messages` | `/messages` | 默认，对应 Anthropic Messages API |
| `openai-responses` | `/responses` | Codex 0.153.4+ 唯一支持的 wire_api |
| `chat-completions` | `/chat/completions` | 兜底，不推荐 |

### 1.2 Provider（渠道）：单 type/baseUrl → 多协议 endpoints

```ts
// 现状（单协议）
interface Provider {
  type: 'openai-compatible' | 'anthropic' | 'gemini'; // 出站协议
  baseUrl: string;
}

// 目标（多协议 endpoints）
interface Provider {
  endpoints: Record<WireProtocol, { baseUrl: string }>;
  // 例：OpenAI 渠道 → { 'openai-responses': { baseUrl }, 'chat-completions': { baseUrl } }
  //     Anthropic 渠道 → { 'anthropic-messages': { baseUrl } }
}
```

- `type` 保留与否：出站协议由「所选 endpoint 的协议」隐式决定，可保留 `type` 作默认协议标记，也可移除——开发时收敛。
- 存量迁移：`type`+`baseUrl` → `endpoints[默认协议] = { baseUrl }`。
- 各官方渠道「协议 → baseUrl」默认矩阵见 [`PROVIDER_WIRE_PROTOCOL_SUPPORT.MD`](./PROVIDER_WIRE_PROTOCOL_SUPPORT.MD)。

### 1.3 agent bot（Rock 本地）：wireProtocol

```ts
interface BotDefinition {
  // ... 现有字段
  wireProtocol?: WireProtocol; // 默认 'anthropic-messages'
}
```

- 存 **Rock 本地 bot 配置**（`rock-bot-manager`），云端 agent schema 不存。
- 绑定工具时按工具能力推荐：Codex → `openai-responses`；Pi/Claude Code/DSH → `anthropic-messages`。
- 前端（agent 详情 / bot 卡片）展示 agent 支持的协议列表。

---

## 2. 协议识别与透传（relay 不翻译）

### 2.1 协议识别 = pathSuffix

外部工具 base_url 指向 `http://127.0.0.1:4090/v1/bots/{agentBotId}`，工具按自身协议追加路径：

| 工具 | 追加路径 | 协议 |
|---|---|---|
| Codex（`wire_api=responses`） | `/responses` | openai-responses |
| Pi / Claude Code | `/messages` | anthropic-messages |
| 旧工具（chat） | `/chat/completions` | chat-completions |

`rock-llm-relay` 现有 `parseRelayRoute('/v1/bots/{agentBotId}{pathSuffix}')` 已天然拿到 pathSuffix，**按 pathSuffix 映射协议**，透传 pathSuffix + 注入溯源 header（`x-seagull-agent-bot-id`/`employee-id`/`connector-client-id`/`relayed`），转发到 Proxy 对应端点。

> relay 可选加 `x-seagull-wire-protocol: <P>` header 作显式声明；但以 pathSuffix 为准（header 仅冗余/校验）。

### 2.2 时序图

```mermaid
sequenceDiagram
  participant TOOL as 外部工具(Codex)
  participant RELAY as rock-llm-relay
  participant PROXY as LLM Proxy
  participant UP as 上游 Provider

  TOOL->>RELAY: POST /v1/bots/{botId}/responses (responses 格式)
  RELAY->>RELAY: pathSuffix=/responses → 协议=openai-responses；注入溯源 header
  RELAY->>PROXY: POST /v1/bots/{botId}/responses (responses 原样透传)
  PROXY->>PROXY: 鉴权→额度→记忆注入→路由（按 responses 语义）
  alt 上游 = OpenAI(responses endpoint)
    PROXY->>UP: POST {endpoints[responses].baseUrl}/responses (直通)
  else 上游 = Anthropic(messages endpoint)
    PROXY->>UP: responses→anthropic-messages 翻译 → POST /messages
  end
  UP-->>PROXY: 流式结果（原协议）
  PROXY-->>RELAY: 流式透传（原协议）
  RELAY-->>TOOL: 流式透传（原协议）
```

---

## 3. 翻译矩阵（Proxy 出站，透传优先）

| 入站协议 ↓ / 上游协议 → | anthropic-messages | openai-responses | gemini |
|---|---|---|---|
| anthropic-messages | ✅ 直通 | 🟡 翻译（首版） | 🔵 后续 |
| openai-responses | 🟡 翻译（首版） | ✅ 直通 | 🔵 后续 |
| chat-completions（兜底） | 🔵 后续 | 🔵 后续 | 🔵 后续 |

- 首版只做 **anthropic ↔ responses** 一对翻译（覆盖 Codex↔Anthropic 上游）。
- gemini 出站、chat-completions 入站→其他出站翻译留后续。

### 3.1 翻译映射要点（anthropic ↔ responses）

| 维度 | anthropic-messages | openai-responses |
|---|---|---|
| system | 顶层 `system`（string / blocks） | 顶层 `instructions` |
| 用户/助手 | `messages[{role, content:[blocks]}]` | `input` items（`message` + `content` parts） |
| 工具声明 | `tools[{name, description, input_schema}]` | `tools[{type:'function', name, description, parameters}]` |
| 工具调用 | `tool_use{id,name,input}` 块 | `function_call{call_id,name,arguments}` item |
| 工具结果 | `tool_result{tool_use_id, content}` 块 | `function_call_output{call_id, output}` item |
| max_tokens | `max_tokens`（必填） | `max_output_tokens` |
| usage | `usage{input_tokens,output_tokens,cache_*}` | `usage{input_tokens,output_tokens,total_tokens}` |

---

## 4. usage/会话统一

动机：chat completions 无状态、无会话 id、usage 仅末 chunk。改为：

- **会话级**：responses 用 `previous_response_id`/`store` 关联；anthropic 无服务端会话，会话归属由 Proxy 侧 session 标识（复用 `agent_sessions` + relay 注入的 session id）。
- **单步骤级**：responses 每次 `response` 有独立 `usage`（`response_id` 关联单步骤）；anthropic 每次请求有独立 `usage`（含 cache tokens）。
- Proxy 把二者归一为「会话 + 步骤 + usage」三元组写 `agent_messages`，替代 chat 无状态 usage。

---

## 5. 与现有代码的映射

| 现状 | 目标 |
|---|---|
| `provider.schema.ts` `type`（单值）+ `baseUrl` | `endpoints: Record<WireProtocol, { baseUrl }>` |
| `rock-llm-relay` 固定转发 `/chat/completions` | 按 pathSuffix 识别协议 + 透传 |
| `llm-proxy` 入站 chat + responses（REQ-0039/0040） | 增加 anthropic-messages 入站（REQ-0126，已落地 `/v1/bots/{agentBotId}/messages`） |
| `cloud-llm-adapter` 硬编码 `/v1/bots/{agentId}/chat/completions` | 按 bot 绑定渠道 `supportedProtocols` 优先级选择 + 三协议出站（REQ-0145，已落地） |
| `proxy/adapters/*`（内部标准 OpenAI chat → 上游 native） | 透传优先 + anthropic↔responses 翻译 |
| chat completions usage 收集 | 会话/单步骤 usage 统一（REQ-0128） |
