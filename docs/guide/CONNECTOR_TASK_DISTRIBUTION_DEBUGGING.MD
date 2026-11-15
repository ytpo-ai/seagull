# CONNECTOR 任务分发链路调试（thin-relay → codex 委派）

> 定位：Rock（ConnectorClient）任务分发「最后一环」的调试交接文档。
> 状态：**未完成**——thin-relay 的 LLM 调用未触发 codex 委派。
> 关联 feature：`docs/feature/CONNECTOR.md`；requirement：`CONNECTOR_REQ-014/015`。

---

## 1. 背景与链路全景

目标：Seagull 把任务分发给员工认领的 agent bot，Rock（本地 DSH）收到任务后，thin-relay 会话把任务委派给绑定的外部工具（Codex）执行，执行事件回流 Seagull。

```
Seagull 任务队列
   └─ GET /v1/connectors/gateway/tasks?employeeId=  （Rock 轮询）
   └─ POST /v1/connectors/gateway/tasks/:id/run      （分配 owner=bot + in-progress）
Rock（~/.rock profile，端口 3087）rock-tasks.runTask
   ├─ ① assignTask（后端 run 端点）
   ├─ ② launchSession：ctx.agents.create({ agentOptions: { provider: seagull-cloud, model: seagull-relay, agentId: botId } })
   │        → thin-relay preset（persona: 只委派给 subagent_codex；唯一工具 = tool-subagent → codex）
   │        → followup(任务标题+描述)
   ├─ ③ registerSession（POST /v1/connectors/gateway/sessions，sessionId↔bot 映射）
   └─ 事件经 gateway-reporter → POST /v1/connectors/report → Seagull 入库
thin-relay agent 做一次 LLM 调用（决定「调用 subagent_codex 工具」）
   └─ cloud-llm-adapter（provider=seagull-cloud, relay:true）
        → Seagull POST /v1/bots/{agentBotId}/chat/completions（connector key 鉴权 + seat_claim ownership）
   └─ 返回「工具调用 subagent_codex(prompt=任务)」→ thin-relay 执行工具
codex 子进程（subagent-codex provider spawn）
   └─ LLM 经 rock-llm-relay(127.0.0.1:4090) → Seagull /v1/bots/{agentBotId}/responses（connector key 由 relay 从 onboarding 注入）
   └─ 本地执行命令（pwd/ls 等）
codex 结果 → thin-relay → 回复 → run.complete → 事件回流
```

---

## 2. 当前状态（已打通 / 卡点）

| 环节 | 状态 | 证据 |
|---|---|---|
| 任务分配 + 会话注册 + 事件回流 | ✅ | agents 日志 `runTask`/`registerSession`；`connector_sessions`/`connector_events` 有记录 |
| Seagull LLM Proxy 接受 codex（Responses） | ✅ | 已提交（seagull 仓库 `d0fff29`）；`POST /v1/bots/{id}/responses` 直测返回「你好」 |
| rock-llm-relay（D-034）挂载 | ✅ | 已提交（workspace/rock 仓库 `a192c96691`）；重启后 4090 监听；relay→Seagull 自测返回「你好」 |
| codex 命令执行（pwd） | ✅ | `subagent_codex`（web profile 3080）跑通，返回 `/Users/van/Workspace/seagull` |
| chat/completions 端点（非流式/流式/带 tools） | ✅ | 直测均 200 返回正常 |
| **thin-relay LLM → 触发 codex 委派** | ❌ **卡点** | 05:54:16 的 thin-relay LLM 请求后，**没有 `/responses` 请求**（codex 未执行），任务仍 in-progress |

---

## 3. 待确认的两个问题（本次调试目标）

1. **thin-relay 实际请求里 `agentId` 是否被正确传成了 `botId`**（还是 fallback 成了 `sessionId`）。
2. **工具调用（subagent_codex）是否被流式回传**给 cloud-llm-adapter（还是被 chat/completions 流式路径丢弃）。

---

## 4. 关键代码路径

### Rock 侧（workspace/rock，已提交）

- `packages/rock/rock-tasks/src/index.ts` — `launchSession()`：`agentOptions = { provider: 'seagull-cloud', model: 'seagull-relay', agentId: botId }`；`sessionId = `${botId}-${randomUUID()}``；`agents.create({ sessionId, agentOptions, setup })`。
- `packages/rock/cloud-llm-adapter/src/adapter.ts` — `stream()`：`const agentId = options.agentId ?? (options.sessionId === undefined ? undefined : String(options.sessionId))`；`relay:true` 时 URL = `${baseUrl}/v1/bots/${agentId}/chat/completions`。
- `packages/core/agent-loop/src/agent.ts:747` — 组装 `GenerateOptions`：`...this.options.agentId === undefined ? {} : { agentId: this.options.agentId }`。
- `packages/core/agent/src/runtime-types.ts:42` — `AgentOptions.agentId?: string`（注释写明「Rock: the Seagull agent-bot id」）。

### Seagull 侧（seagull 仓库，已提交）

- `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts` — `chatForBot`（`/v1/bots/:agentBotId/chat/completions`）与 `responsesForBot`（`/v1/bots/:agentBotId/responses`）：connector key 鉴权 → employeeId → `resolvePipelineByBotId`（seat_claim ownership）。
- `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` — `streamWith()`（chat completions 流式尾段）：只通过 `onToken` 回传文本 delta，**不流式回传工具调用**；`resolvePipelineByBotId` 做 ownership 校验。
- `app/backend/apps/agents/src/modules/proxy/proxy.service.ts` — `streamChat()`：`onToken` 只触发 `delta.content`；工具调用 delta 只被 `accumulateToolCalls()` 收进 `result.toolCalls`，**没有回调流回客户端**。

---

## 5. 关键证据（2026-11-16 05:54 那次「执行」）

- gateway(3100) 日志两条请求：
  - `POST /v1/bots/{sessionId=69a04a...-bb9acf08-...}/chat/completions` → **8ms**（用 sessionId 当 bot，实测返回 403 `does not own bot`）。
  - `POST /v1/bots/{botId=69a04a...}/chat/completions` → **471ms**。
- agents(3002) 日志 05:54 段**无 `[llm.routed]`**（说明没走通路由到模型）；而后来直测 05:57-05:58 是有的。
- `agent_messages` 21:54:17 出现一条 `model=undefined, tokens=0, content=""` 的记录（疑似 thin-relay LLM 的空结果/失败）。
- `connector_events` 的 `run.complete` 事件 `outcome="[object Object]"`（**gateway-reporter 把对象 String() 了，序列化 bug**，看不到真实结果）。
- 直测结论：
  - `POST /v1/bots/{botId}/chat/completions`（非流式 + 流式 + 带 tools，onboarding key）→ 都 200，模型回文本。
  - `POST /v1/bots/{sessionId}/chat/completions` → 403 `does not own bot`。

---

## 6. 假设与下一步

### 假设 A（agentId 没传成 botId）

`agentOptions.agentId = botId` 理论上会经 agent-loop 写入 `GenerateOptions.agentId`，但需验证 `ctx.agents.create` 是否真的把 `agentOptions` 传到了 agent-loop 的 `options`（若没传，`options.agentId` 为 undefined，cloud-llm-adapter 就 fallback 到 `sessionId`）。

**验证方式**：在 `cloud-llm-adapter/src/adapter.ts` 的 `stream()` 里加一行日志，打印 `options.agentId` / `options.sessionId` / 最终 URL；再点一次「执行」看 4090 之前的真实请求。

**若成立**：修 `rock-tasks.launchSession`（把 sessionId 用 botId，或确保 agentId 传递），或修 agent-loop/agents.create 的 agentId 传递。

### 假设 B（工具调用没被流式回传）

即使 agentId 正确、模型返回了「调用 subagent_codex」的工具调用，`streamWith()`/`streamChat()` 也只流文本（`onToken`），工具调用 delta 只进 `result.toolCalls`，没有回传给 cloud-llm-adapter → thin-relay 拿不到工具调用，自然不会委派 codex。

**验证方式**：在 thin-relay 的 LLM 请求里带 tools，观察 cloud-llm-adapter 收到的 SSE 里有没有 `delta.tool_calls`。

**若成立**：在 `proxy.service.ts` 的 `streamChat` 增加工具调用 delta 的回调，并在 `llm-proxy.service.ts` 的 `streamWith` 里按 OpenAI chat completions 格式（`choices[].delta.tool_calls`）回传。

### 次要 bug（顺手修）

- gateway-reporter（workspace/rock）把 `run.complete` 的 outcome 对象 `String()` 成 `[object Object]`，应 JSON 序列化。

---

## 7. 环境事实（新 session 免重新踩）

| 项 | 值 |
|---|---|
| Seagull gateway / agents | 3100 / 3002（legacy 3001、ws 3003、channel 3006） |
| Rock（~/.rock profile） | 3087，relay 4090 |
| DSH web（本 session） | 3080 |
| 员工 employeeId | `4729b6af-631a-4dfd-b4ce-1d1d621d0313` |
| bot（Coder-X）agentBotId | `69a04a2574989e4972c4cbb9`，绑定模型 `deepseek-v4-flash`（上游 `deepseek-flash`） |
| 任务 | `e8458b51-4b80-4706-bb25-d8d095a76396`「天气信息收集」 |
| connector key（onboarding） | 见 `workspace/rock/.rock/connector-key.json`（clientId `f80ad5b8...`，employee 同员工） |
| connector key（另一把，同样有效） | 用户提供的 `sk-connector-dee2f419...`（clientId `49b4e1...`） |
| Rock onboarding 记录 | `workspace/rock/.rock/connector-key.json` |
| codex home | `/tmp/codex-proxy-test/config.toml`（seagull provider 指向 relay 4090，临时目录） |
| 运行中 Rock 的 profile patch | `~/.rock/profiles/rock/cordis.patch.yml`（subagent-codex env: CODEX_HOME + SEAGULL_CONNECTOR_KEY=sk-dummy；llm-cloud baseUrl=3100） |

> 注意：`~/.rock` 与 `~/.dsh` 是本地 DSH profile 配置（非 git）；connector key 属敏感信息，上面仅标注存放位置，不落明文。

---

## 8. 已完成的提交（避免重复工作）

- **seagull 仓库**（分支 `feat/connector-ui-key-claim`）：`d0fff29`（Responses 端点 + 工具往返 + 流式 usage 修复）、`171fbaf`（REQ-016/017 状态 in-review）。
- **workspace/rock 仓库**（分支 `rock/connector-client`）：`a192c96691`（rock-llm-relay 挂载 + 插件/核心更新）。
