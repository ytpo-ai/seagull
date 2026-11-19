# Rock（ConnectorClient）基于 DSH 的扩展设计（实现映射 + 契约冻结）

> 版本：v2（v1 = 3 插件 + 委派器化；v2 扩展本地自包含工作台：多 provider LLM + bot 管理 UI + 本地可观测）
> 日期：2026-11-14
> 仓库：`workspace/rock`（clone `deepseek-ai/deepseek-harness` @ 0.2.2-rc.3，分支 `master`）
> 范围：REQ-0024（Rock 本地闭环，已扩展）——3 插件 + agent-loop 委派器化 + Rock preset + 多 provider LLM + bot 管理 UI + 本地可观测面板

---

## 0. 结论速览

Rock = DSH web profile 的「多 agent 条目 preset」+ 3 个新插件 + **本地自包含扩展**。每个 agent bot（云端认领 ∪ 本地自定义）映射为 agent-loop 的**一个 agent 条目**，执行后端绑定一个 subagent provider（codex daemon socket / dsh-sdk stdio / dsh-remote / opencode REST），LLM 路由走**多 provider OpenAI-compatible adapter**（官方 API + key，或 `seagull-cloud`），session 事件经 `gateway-reporter` 出站上报 + **本地 `session-persistence` 落库**，bot 管理 + 可观测通过 **Client UI 页面**呈现。

**已冻结的 DSH 扩展点**（基于源码逐一定位）：

| 能力 | DSH 现成扩展点 | Rock 新增 |
|---|---|---|
| 接入 Codex/DSH/opencode | `dsh-subagent-codex`（daemon socket）/ `dsh-subagent-dsh-sdk`（stdio）/ `dsh-subagent-dsh-remote`（web Remote API）/ `dsh-subagent-opencode`（REST）（`ctx.subagents.registerProvider`） | 复用 |
| 委派工具 | `dsh-tool-subagent`（`provider` + `toolName`） | 复用 |
| 多 agent 条目 | `dsh-agent-loop` `Config.agents`（`id`/`provider`/`model`/`sessionId`/`resumeSessionId`/`cwd`） | 复用 |
| LLM 路由（官方 API + key） | `dsh-llm` `LlmAdapter`（`ctx.llm.registerAdapter(providers, adapter)`） | 插件① cloud-llm-adapter（泛化为多 provider） |
| 认领同步 + 本地 bot | `dsh-agent-loop` `Config.agents` 注入 | 插件② seagull-identity（认领 ∪ 本地自定义） |
| 出站上报 | `dsh-session` 事件流（`ctx.events` / session event） | 插件③ gateway-reporter |
| 事件本地落库 | `dsh-session-persistence`（SQLite/JSONL） | 复用 |
| 轮/步/token 统计 | `dsh-session-stats` projection（`turns`/`steps`/`decodeTokens`） | 复用 |
| 会话检索 | `dsh-session-query` | 复用 |
| 凭据存储 | `dsh-credentials`（apiKey 不落明文） | 复用 |
| Bot 管理 / 可观测 UI | Client slot（`dsh.client` + `ctx.slots.inject`） | 插件⑤ rock-bot-manager / 插件⑥ rock-observability |

---

## 1. Rock preset（web profile）

在 `packages/bundle/rock-app/` 新增一个 web bundle（或复用 web-app + 独立 preset），preset 挂：

```yaml
- name: '@deepseek-ai/dsh-agent-loop'
  config:
    agents:
      # 由插件② seagull-identity 同步云端认领关系生成（或 standalone 本地声明）
      - id: agent-bot-C
        provider: seagull-cloud          # 插件①：LLM 走云端
        model: seagull-relay             # 委派器化下仅用于最小调度
        # 绑定工具：subagent-codex（由「绑定配置」决定）
```

- **委派器化**：每个 agent 条目只挂 `tool-subagent`（provider=绑定工具 codex/acp/dsh-sdk），persona 声明 thin relay（只委派、不思考）。
- **standalone 分支**：无 `SeatClaim` 时，本地直接声明 agent 条目 + 绑定工具。

---

## 2. 插件① cloud-llm-adapter（`packages/rock/cloud-llm-adapter/`，泛化为多 provider）

**职责**：把 Rock 内 `ctx.llm` 的模型调用按 **per-bot provider** 路由到对应上游——官方 OpenAI-compatible 端点（任意 `baseUrl + apiKey`）或云端 Seagull LLM Proxy（`seagull-cloud`）。

**扩展点**：实现 `@deepseek-ai/dsh-llm` 的抽象类 `LlmAdapter`（`src/index.ts` `abstract class LlmAdapter`）：

- `stream(options: GenerateOptions): AsyncIterable<StreamChunk>`（唯一必须实现）——把 DSH `GenerateOptions`（`messages`/`tools`/`model`/`signal`）翻译为 OpenAI-compatible `/v1/chat/completions` 请求，携带 `Authorization: Bearer <apiKey>`，SSE 流式解析回 `StreamChunk`。
- `listModels(provider)`——从对应 provider 拉取可用模型（或返回透传占位模型）。
- `resolveModel(provider, model, signal)`——返回 `LlmResolvedModelInfo`。
- `providerInfo(provider)`——返回 `{ id, name }` 显示元数据。

**多 provider 注册**：`ctx.llm.registerAdapter(providers, adapter)`，其中 `providers` 为配置中的所有 provider id（含 `seagull-cloud` 及用户自定义官方 provider，如 `openai`/`deepseek`/`qwen` 等）。每个 provider 的 `baseUrl`/`apiKey`/`models` 来自 `BotDefinition.llm` 或全局 `providers` 配置。

**Config**（cordis.yml 可覆盖，非硬编码）：

```yaml
providers:
  seagull-cloud:                    # 默认云端路由（可选）
    baseUrl: http://127.0.0.1:3000
    apiKey: ${SEAGULL_AGENT_API_KEY} # 走 credentials/env
  deepseek:                          # 官方 API 直连（自定义 bot 用）
    baseUrl: https://api.deepseek.com
    apiKey: ${DEEPSEEK_API_KEY}
    models: [deepseek-chat, deepseek-reasoner]
```

**契约**：官方直连走标准 OpenAI-compatible `/v1/chat/completions`；`seagull-cloud` 复用 M3 的 `/v1/chat/completions` 8 步流水线端点（鉴权→渠道→额度→记忆注入→路由→转发→usage），Rock 侧只做「OpenAI-compatible 转发」。

---

## 3. 插件② seagull-identity（`packages/rock/seagull-identity/`，bot 来源扩展）

**职责**：合并 bot 来源 = 云端认领（`SeatClaim`：agentBotId ↔ employeeId）∪ **本地自定义 `BotDefinition`** → 生成 agent-loop `Config.agents` 多条目（per-bot `provider/model`）+ 绑定工具。

**扩展点**：
- 拉取：`GET <gatewayBaseUrl>/connectors/clients/claims?employeeId=<id>`（Phase 2 端点，第一版可先本地 JSON 文件降级）。
- 本地自定义：从 `rock-bot-manager` 的 `BotDefinition` 存储读取自定义 bot（官方 LLM + key + 工具绑定），与认领 bot 取并集。
- 注入：将每个 bot 渲染为 agent-loop `Config.agents` 条目，`provider` 取 bot 自己的 `llm.provider`（官方 provider 或 `seagull-cloud`）、`model` 取 bot 自己的 `llm.model`；绑定工具由 `ToolBinding` 决定。
- 绑定工具：`tool-subagent` 的 `provider` 指向 `codex`/`acp`/`dsh-sdk`（由本地配置决定，每个 bot 独立会话）。

**Config**：`gatewayBaseUrl`、`employeeId`、`claimFile`（降级）、`bindings`（`agentBotId → toolType`）、`botDefinitions`（本地自定义 bot 列表，可由 UI 覆写）。

**约束**：每个 agent bot 独立会话（D-033 工具独占）；排他认领、离线不解除、长期绑定——这些语义在**云端**（REQ-0025 `seat_claims`）强制，Rock 侧只消费认领关系；本地自定义 bot 不受云端认领约束。

---

## 4. 插件③ gateway-reporter（`packages/rock/gateway-reporter/`）

**职责**：订阅 session 事件 → 出站批量上报云端 ConnectorGateway，本地缓冲 + 离线补传。

**扩展点**：订阅 `dsh-session` 事件流（session 事件 / `ctx.events`），把 M3 四类事件（`session.*`/`llm.*`/`tool.*`/`step.*`）映射为出站报文。

**契约（冻结）**：复用 M3 事件 schema（`AGENT_CONNECTOR_PROTOCOL.MD` §6.2），加溯源字段：

```ts
interface RockReportEvent extends ConnectorEvent {
  eventId: string; sessionId: string; type: string; timestamp: string; payload: object;
  // 新增溯源（REQ-0026 在云端校验）：
  employeeId?: string;         // 认领员工
  connectorClientId?: string;  // Rock 实例
  relayed: true;               // 经 Rock 转发
}
```

**上报**：`POST <gatewayBaseUrl>/v1/connectors/sessions/:id/events`（批量 + eventId 幂等，第一版短连接批量上报 + 定时拉取降级）。
**离线补传**：本地 SQLite/JSONL 缓冲，断网时落盘，恢复后按序补传（eventId 幂等去重）。

**Config**：`gatewayBaseUrl`、`connectorClientId`、`bufferPath`、`flushIntervalMs`、`maxBatchSize`。

---

## 4.5 插件④ rock-llm-relay（`packages/rock/rock-llm-relay/`，D-034）

**职责**：提供 OpenAI-compatible 内网转发端点。外部工具 base_url 指向它，Rock 注入溯源后转发云端 LLM Proxy，使 LLM 链路也带认领信息（统一鉴权 + 认领校验闭环）。

**扩展点**：Node `http` 模块起本地服务（`127.0.0.1`，可配端口），`POST /v1/bots/{agentBotId}/chat/completions` 解析 agentBotId → 查 `seagull-identity` 认领 → 追加溯源 header → 转发 `${cloudBaseUrl}/v1/chat/completions` → SSE 透传回外部工具。

**契约（冻结）**：溯源 header 约定：

| Header | 含义 |
|---|---|
| `X-Seagull-Agent-Bot-Id` | agent bot（从 base_url 路径解析） |
| `X-Seagull-Employee-Id` | 认领员工（查 seagull-identity） |
| `X-Seagull-Connector-Client-Id` | Rock 实例 |
| `X-Seagull-Relayed: true` | 经 Rock 转发 |

**Config**：`port`、`host`、`cloudBaseUrl`、`agentApiKey`（云端 Bearer）、`connectorClientId`。

**身份映射（D-034 定案）**：每 bot 独立 base_url 路径 `/v1/bots/{agentBotId}`，外部工具 spawn 时由 Rock 按 bot 配置 base_url。

---

## 4.6 插件⑤ rock-bot-manager（`packages/rock/rock-bot-manager/`，本地 bot 管理）

**职责**：Rock UI 可增删改查自定义 agent bot；`BotDefinition` 持久化 + 热生效到 agent-loop `agents`。

**扩展点**：
- Host 服务：`RockBotService` 读写 `BotDefinition[]`（`storage-sqlite`，或本地 JSON 降级），暴露 `list/create/update/remove`；`apply` 里 `ctx.provide('rockBots', service)`。
- 渲染注入：`seagull-identity` 消费 `rockBots.list()`，与云端 `SeatClaim` 取并集后 `renderAgents()`。
- Client UI：`dsh.client` + `ctx.slots.inject` 注册管理页（列表/新建/编辑/删除表单），写回 `RockBotService`，触发 agent-loop `agents` 重渲染（不重启）。

**`BotDefinition`（冻结）**：

```ts
interface BotDefinition {
  id: string                    // 稳定 bot id（branded）
  name: string                  // 显示名
  llm: {
    provider: string            // 官方 provider id（openai/deepseek/qwen/...）或 seagull-cloud
    baseUrl?: string            // OpenAI-compatible 端点（官方 API）
    apiKeyRef?: string          // credentials 引用，不落明文
    model: string
  }
  tool: { toolType: ToolType }  // codex / pi / dsh / acp / claude-code
}
```

**Config**：`storePath`（SQLite 路径）、`defaultProvider`、`defaultToolType`。

---

## 4.7 插件⑥ rock-observability（`packages/rock/rock-observability/`，本地可观测面板）

**职责**：Rock UI 简单展示本地 session 的「哪个 bot / 哪个 session / 多少轮 / 多少步 / 多少 token」。

**扩展点（复用，不重建）**：
- 数据源：`session-query`（按 `agent id` 过滤 session）+ `session-stats` projection（`turns`/`steps`/`decodeTokens`）。
- Host 查询服务：`RockObservabilityService` 聚合 session 列表 + per-session `session-stats` view（`wire.view` 已把值算好下发 Client）。
- Client UI：`dsh.client` + slot 注册面板（session 列表表：bot / session / turns / steps / tokens）。

**契约（冻结）**：bot 标识取自 session 的 agent id（`Config.agents[].id`，即 bot id）；token 口径第一版 = `decodeTokens`（输出 token），input+output 总量后续扩展 `session-stats` 或新增 token projection。

**Config**：`pageSize`、`refreshIntervalMs`。

---

## 5. agent-loop 委派器化

**做法**（v6 §4.3，REQ-0081 落地后）：
1. 保留 `dsh-agent-loop` 作调度骨架。
2. 每个 agent 条目**唯一工具** = `tool-subagent`（`provider` = 绑定工具），委派工具下沉到 **per-tool preset**（isolated scope），toolName 统一 `subagent`。
3. `rock-app` 提供 per-tool thin-relay preset：`rock-codex`（provider codex）、`rock-dsh`（provider dsh）；`rock-tasks.launchSession` 按 bot 的 `toolType` 绑定路由到对应 preset，未知绑定回退 codex。
4. persona 声明 thin relay：`你是 agent bot X 的委派器，只把任务委派给绑定工具并回传结果，不自行思考/不 call model`。
5. LLM 路由走 `seagull-cloud`（插件①）——即使最小调度 call 也走云端。

> 说明：DSH 的 agent-loop 本质上仍需一次 model call 决定 tool call。委派器化的落地 = 「thin relay persona + 唯一 tool-subagent + LLM 走云端」，把「思考」外移给绑定工具，parent 只做委派转发。DSH 作为绑定工具有两种传输：`dsh-subagent-dsh-sdk` spawn 嵌套 DSH 子进程（`profile: sdk` + 隔离 `dshHome`，REQ-0081）或 `dsh-subagent-dsh-remote` 连常驻 `dsh web` Host（Typert Remote API，非子进程，REQ-0090）。Codex 走 daemon socket（REQ-0082）、opencode 走 REST（REQ-0089），均为非子进程。

---

## 6. 落地顺序（对齐 plan §4 Phase 1）

| 步骤 | 交付物 | 状态 |
|---|---|---|
| clone DSH → Rock | `workspace/rock` | ✅ done |
| P0 验证 | subagent-codex spawn Codex + 事件回流 | ✅ done（real-product 7/7） |
| 插件① | cloud-llm-adapter | ✅ done |
| 插件② | seagull-identity | ✅ done |
| 插件③ | gateway-reporter | ✅ done |
| 委派器化 | Rock preset + thin relay | ✅ done |
| 插件④ | rock-llm-relay（LLM 中转，D-034） | 实现中 |
| 插件① 泛化 | cloud-llm-adapter 多 provider（官方 API + key） | 待开发 |
| 插件⑤ | rock-bot-manager（bot 管理 UI + BotDefinition 存储） | 待开发 |
| 插件⑥ | rock-observability（本地可观测面板） | 待开发 |
| DSH 作为 agent 工具（REQ-0081） | `subagent-dsh-sdk` + per-tool 路由（`rock-codex`/`rock-dsh`） | ✅ done |

## 7. 环境状态（本 session）

1. **Node 版本**：✅ 已装 node 24.22.3（`nvm use 24`）。
2. **Codex**：✅ 已可用（`@openai/codex` v0.169.0，且 subagent-codex 打包的 `@openai/codex@0.153.4` 经 real-product 7/7 验证）。
3. **待办**：`pnpm run dev:web` 全量 build + Web GUI 可见（未跑）。
