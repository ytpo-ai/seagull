# Rock（ConnectorClient）基于 DSH 的扩展设计（实现映射 + 契约冻结）

> 版本：v1（对应 `EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD` v6 的 §4 落地映射）
> 日期：2026-11-14
> 仓库：`workspace/rock`（clone `deepseek-ai/deepseek-harness` @ 0.2.2-rc.3，分支 `master`）
> 范围：CONNECTOR_REQ-001（Rock 本地闭环）——3 插件 + agent-loop 委派器化 + Rock preset

---

## 0. 结论速览

Rock = DSH web profile 的「多 agent 条目 preset」+ 3 个新插件。每个认领的 agent bot 映射为 agent-loop 的**一个 agent 条目**，执行后端绑定一个 subagent provider（codex/acp/dsh-sdk），LLM 路由走 `cloud-llm-adapter`，session 事件经 `gateway-reporter` 出站上报。

**已冻结的 DSH 扩展点**（基于源码逐一定位）：

| 能力 | DSH 现成扩展点 | Rock 新增 |
|---|---|---|
| spawn Codex/Pi/DSH | `dsh-subagent-codex` / `dsh-subagent-acp` / `dsh-subagent-dsh-sdk`（`ctx.subagents.registerProvider`） | 复用 |
| 委派工具 | `dsh-tool-subagent`（`provider` + `toolName`） | 复用 |
| 多 agent 条目 | `dsh-agent-loop` `Config.agents`（`id`/`provider`/`model`/`sessionId`/`resumeSessionId`/`cwd`） | 复用 |
| LLM 路由云端 | `dsh-llm` `LlmAdapter`（`ctx.llm.registerAdapter(providers, adapter)`） | 插件① cloud-llm-adapter |
| 认领同步 + 绑定 | `dsh-agent-loop` `Config.agents` 注入 | 插件② seagull-identity |
| 出站上报 | `dsh-session` 事件流（`ctx.events` / session event） | 插件③ gateway-reporter |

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

## 2. 插件① cloud-llm-adapter（`packages/rock/cloud-llm-adapter/`）

**职责**：把 Rock 内 `ctx.llm` 的模型调用 base_url 路由到云端 Seagull LLM Proxy（`/v1/chat/completions`）。

**扩展点**：实现 `@deepseek-ai/dsh-llm` 的抽象类 `LlmAdapter`（`src/index.ts` `abstract class LlmAdapter`）：

- `stream(options: GenerateOptions): AsyncIterable<StreamChunk>`（唯一必须实现）——把 DSH `GenerateOptions`（`messages`/`tools`/`model`/`signal`）翻译为 OpenAI-compatible `/v1/chat/completions` 请求，携带 `Authorization: Bearer <agentApiKey>`，SSE 流式解析回 `StreamChunk`。
- `listModels(provider)`——从云端拉取可用模型（或返回透传占位模型）。
- `resolveModel(provider, model, signal)`——返回 `LlmResolvedModelInfo`。
- `providerInfo(provider)`——返回 `{ id, name }` 显示元数据。

**注册**：`ctx.llm.registerAdapter(['seagull-cloud'], adapter)`（在 `apply(ctx, config)` 里，`ctx.effect` 生命周期内）。

**Config**（cordis.yml 可覆盖，非硬编码）：`baseUrl`（云端 LLM Proxy 地址，默认 `http://127.0.0.1:3000`）、`agentApiKey`（Bearer，来自 env/凭据）、`providerName`（默认 `seagull-cloud`）。

**契约**：复用 M3 的 `/v1/chat/completions` 8 步流水线端点（鉴权→渠道→额度→记忆注入→路由→转发→usage），Rock 侧只做「OpenAI-compatible 转发」。

---

## 3. 插件② seagull-identity（`packages/rock/seagull-identity/`）

**职责**：同步云端认领关系（`SeatClaim`：agentBotId ↔ employeeId）→ 生成 agent-loop `Config.agents` 多条目 + 绑定工具。

**扩展点**：
- 拉取：`GET <gatewayBaseUrl>/connectors/clients/claims?employeeId=<id>`（Phase 2 端点，第一版可先本地 JSON 文件降级）。
- 注入：将认领的 `agentBotId` 渲染为 agent-loop `Config.agents` 条目，`provider: seagull-cloud`、绑定工具由本地 `ToolBinding` 决定。
- 绑定工具：`tool-subagent` 的 `provider` 指向 `codex`/`acp`/`dsh-sdk`（由本地配置决定，每个 bot 独立会话）。
- standalone 分支：无云端认领时，本地声明自定义 bot（`agent-bot-E`）。

**Config**：`gatewayBaseUrl`、`employeeId`、`claimFile`（降级）、`bindings`（`agentBotId → toolType`）。

**约束**：每个 agent bot 独立会话（D-033 工具独占）；排他认领、离线不解除、长期绑定——这些语义在**云端**（REQ-002 `seat_claims`）强制，Rock 侧只消费认领关系。

---

## 4. 插件③ gateway-reporter（`packages/rock/gateway-reporter/`）

**职责**：订阅 session 事件 → 出站批量上报云端 ConnectorGateway，本地缓冲 + 离线补传。

**扩展点**：订阅 `dsh-session` 事件流（session 事件 / `ctx.events`），把 M3 四类事件（`session.*`/`llm.*`/`tool.*`/`step.*`）映射为出站报文。

**契约（冻结）**：复用 M3 事件 schema（`AGENT_CONNECTOR_PROTOCOL.MD` §6.2），加溯源字段：

```ts
interface RockReportEvent extends ConnectorEvent {
  eventId: string; sessionId: string; type: string; timestamp: string; payload: object;
  // 新增溯源（REQ-003 在云端校验）：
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

## 5. agent-loop 委派器化

**做法**（v6 §4.3）：
1. 保留 `dsh-agent-loop` 作调度骨架。
2. 每个 agent 条目**唯一工具** = `tool-subagent`（`provider` = 绑定工具）。
3. persona 声明 thin relay：`你是 agent bot X 的委派器，只把任务委派给绑定工具并回传结果，不自行思考/不 call model`。
4. LLM 路由走 `seagull-cloud`（插件①）——即使最小调度 call 也走云端。

> 说明：DSH 的 agent-loop 本质上仍需一次 model call 决定 tool call。委派器化的落地 = 「thin relay persona + 唯一 tool-subagent + LLM 走云端」，把「思考」外移给绑定工具，parent 只做委派转发。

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

## 7. 环境状态（本 session）

1. **Node 版本**：✅ 已装 node 24.22.3（`nvm use 24`）。
2. **Codex**：✅ 已可用（`@openai/codex` v0.169.0，且 subagent-codex 打包的 `@openai/codex@0.153.4` 经 real-product 7/7 验证）。
3. **待办**：`pnpm run dev:web` 全量 build + Web GUI 可见（未跑）。
