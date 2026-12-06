# Rock Bot 功能代码逻辑与排查路径

> 本文是「稳定项目知识」类文档，梳理 Rock bot（绑定 / 配置 / 中继 / skill / 部署 / 调试）的
> 模块职责、关键数据流、协议约定与排查路径，供后续排查同类问题（尤其是「bot 部署成功但调试失败」）时参考。
>
> ⚠️ 现状快照：文中文件路径 / 函数名 / 常量复述当前代码结构，可能滞后于实际实现，以代码为准。

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | ROCK_BOT_FEATURE_MAP |
| 文档类型 | 稳定项目知识 |
| 所属项目 | Rock（孵化项目；跨 seagull 后端 + rock 仓库） |
| Agent Name | dsh |
| Agent Session | session-3ee1a1f9-4ef5-430c-86fd-6f438cbb1fd4 |
| 创建日期 | 2026-12-05 |
| 最后更新 | 2026-12-05 |

---

## 1. 功能全景（一页看懂）

Rock 把一个「云端 agent bot」接到本地外部执行器（codex / opencode / dsh）上，让外部执行器借用 Seagull 云端的模型。一条 bot 的生命周期：

```
绑定(bind) ──▶ 部署(deploy) ──▶ 调试(test/debug) ──▶ 真实任务执行
```

| 阶段 | 做了什么 | 结果落点 | 关键入口 |
|---|---|---|---|
| 绑定 | bot ↔ toolType(codex/opencode/dsh) | `bindings.json` / `BotDefinition.tool` | `rock-bot-manager#rebindBot` |
| 部署 | 助理(skill)把 bot 写进外部执行器配置 | codex `config.toml` / opencode config | `rock-bot-manager#deployBot` → `launchDeploy` |
| 调试 | thin-relay 委托器跑一条冒烟 prompt | 调试面板 + `bot-test-*` session | `rock-bot-manager#testBot` → `launchTest` |
| 执行 | 同一 thin-relay 链路委托真实任务 | 任务结果 | `rock-tasks` / `rock-bot-manager` |

**两条 LLM 出站路径（关键区分）：**

```
① 委托器主请求：   delegator agent ──▶ cloud-llm-adapter ──▶ 云端 proxy(3100)   （直接，需 agentId）
② 外部执行器请求： codex daemon    ──▶ rock-llm-relay(4090) ──▶ 云端 proxy(3100) （loopback 中继）
```

排查时**看哪条路径的日志缺了请求**，就能定位问题在哪一侧。

---

## 2. 模块职责边界

### 2.1 `packages/rock/rock-bot-manager/`（bot 注册 / 绑定 / 部署 / 调试控制器）

| 文件 | 职责 |
|---|---|
| `service.ts` | 本地 bot 注册（`RockBotService`）：CRUD + 校验，`list/get/create/update/remove`、`getBinding/setBinding`、`getDeployment/setDeployment` |
| `store.ts` | JSON 落盘：`JsonFileBotStore`(bots.json)、`JsonFileBindingStore`(bindings.json)、`JsonFileDeploymentStore`(deployments.json)，原子写(tmp+rename) |
| `types.ts` | `BotDefinition`(id/name/role/llm/tool)、`DeploymentRecord`、`LlmProxyChecklist`、`BotDebugState` |
| `unify.ts` | `buildUnifiedBots`：合并 local + claimed + assistant 三种来源 → `BotRow[]`；`resolveBotToolType` |
| `proxy.ts` | `buildLlmProxyChecklist`：由 relay facts 组装 checklist（providerId/baseUrl/apiKey/modelId/wireProtocol） |
| `tool-preset.ts` | `presetForToolType`：`codex→rock-codex`、`dsh→rock-dsh-remote`、`opencode→rock-opencode`，未知回退 codex |
| `index.ts` | `RockBotController`（Remote）：`listBotsUnified / rebindBot / deployBot / testBot / getLlmProxy` 等，以及 `launchTest`(调试) / `launchDeploy`(部署) 两条 session 启动链 |

关键常量（`index.ts`）：
- `TEST_PROVIDER = 'seagull-cloud'`、`TEST_MODEL = 'seagull-relay'`
- `ASSISTANT_PRESET = 'assistant'`
- `DEPLOY_SKILLS = { codex:'rock-config-codex', dsh:'rock-config-dsh', opencode:'rock-config-opencode' }`

### 2.2 `packages/rock/seagull-identity/`（云端身份 / 绑定）

- `service.ts` `SeagullIdentityService`：`sync()` 从 gateway 拉 claims/assistants（`claimFile` 本地降级）；
  `toolBindingOf(id)`（local bot → `bot.tool`；否则 `claimedBindingOf ?? static bindings ?? defaultToolType`）；
  `modelOf(id)`；`renderAgents()` 渲染 agent-loop 条目。

### 2.3 `packages/rock/cloud-llm-adapter/`（委托器出站 LLM 路由）

- `adapter.ts` `CloudLlmAdapter`：
  - `relay` 路由**强制要求 `GenerateOptions.agentId`**，缺失抛 `relay route requires an agent-bot id`（`INVALID_REQUEST`）。
  - relay URL：`{baseUrl}/v1/bots/{agentId}{pathSuffix}`，`pathSuffix ∈ {/messages, /responses, /chat/completions}`。
  - 协议优先级：`anthropic-messages > openai-responses > chat-completions`。
  - `record()` → `onRequest` → 落 `llm-adapter-logs.jsonl`（含 agentBotId / wireProtocol / status / error / tokens）。

### 2.4 `packages/rock/rock-llm-relay/`（loopback 中继，外部工具用）

- `relay.ts` `RockLlmRelay`（监听 `4090`）：
  - 解析 `/v1/bots/{agentBotId}{pathSuffix}`，转发到 `${cloudBaseUrl}/v1/bots/{agentBotId}{pathSuffix}`，注入 connector key + provenance headers。
  - **未授权(401) 直接返回、不写日志**；其余每次转发都 `record()` → 落 `llm-relay-logs.jsonl`。
- `key-service.ts`：relay key 落 `relay-key.json`（`sk-rock-...`）。

### 2.5 `packages/subagent/subagent-codex/`（委托 codex 执行器）

| 文件 | 职责 |
|---|---|
| `index.ts` | `CodexProvider`：`resolveCodexModel`（父 agent 的 `agentOptions.model` 优先），`stdio`/`socket` 两种 transport |
| `run.ts` | `startCodexRun`(stdio，spawn `codex app-server --stdio`)；`failureDiagnostic` 生成 `Product subagent failure (...)`；`CodexRunFailure` |
| `daemon.ts` | `startCodexDaemonRun`(socket，`ws+unix://` 连 daemon 控制 socket)；`startThread(cwd, ephemeral=false)` |
| `wire.ts` | `CodexAppServerWire`：`initialize / startThread / runTurn`；`failureInfo` 把 codex 的 `codexErrorInfo` 归类 |

`codexErrorInfo` → 分类映射（`wire.ts#failureInfo`）：

| codexErrorInfo | category |
|---|---|
| contextWindowExceeded | limit(maxTokens) |
| sessionBudgetExceeded / usageLimitExceeded | limit |
| serverOverloaded / internalServerError | service |
| cyberPolicy / misalignmentPolicyViolation / unauthorized | access-policy |
| badRequest / threadRollbackFailed / **other** | **product-error** |
| sandboxError | access-policy(sandbox) |
| httpConnectionFailed / responseStream* | transport |

> 本次「子智能体执行失败」就是 codex 报 `codexErrorInfo:"other"`（缺环境变量）→ `product-error`。

### 2.6 `app/data/seed/skills/rock-config-codex.md`（部署技能）

- 写 `~/.codex/config.toml`：`model` / `model_provider` + `[model_providers.X]`（`base_url`、`experimental_bearer_token`、`wire_api`）。
- 重启 daemon、健康检查（curl relay 冒烟 + 真实 `codex exec`）。

---

## 3. 关键数据流（分析路径）

### 3.1 调试链路（`testBot` → codex 执行）

```
testBot(id)
  → resolveDebugBot(id)
      · local bot: agentOptions = { provider: local.llm.provider, model: local.llm.model }   ← 无 agentId
      · cloud bot: agentOptions = { provider: seagull-cloud, model: 绑定模型, agentId: id }   ← 有 agentId
  → launchTest:
      agents.create(sessionId = "bot-test-<uuid>", preset = presetForToolType(toolType) = rock-codex, agentOptions)
      followup(debugPrompt)
  → delegator agent（rock-codex preset，唯一工具 subagent）
      ① 主请求 → cloud-llm-adapter → /v1/bots/{agentId}/messages → 云端 proxy      （带 agentId，成功）
      ② tool-subagent → subagent-codex(socket 连 codex daemon)
           → codex 读 ~/.codex/config.toml → POST /v1/bots/{agentBotId}/responses
           → rock-llm-relay(4090) → 云端 proxy                                    （外部执行器路径）
  → 结果经 recordTestEvent / subagent/end → finalizeTestFromChild 回填调试面板
```

排查要点：
- ① 的日志在 `llm-adapter-logs.jsonl`；② 的日志在 `llm-relay-logs.jsonl`。
- **② 缺日志 = codex 在发请求前就失败了**（缺 key / 配置错误），问题在 codex 侧。

### 3.2 部署链路（`deployBot`）

```
deployBot(id, wireProtocol?, deployMcp?)
  → resolveDeployBot(id) → checklist = getLlmProxy(id, wireProtocol)
      (providerId=rock-<agentBotId>, baseUrl=http://127.0.0.1:4090/v1/bots/<id>, apiKey=relay key, modelId, wireProtocol)
  → launchDeploy:
      agents.create(sessionId="bot-deploy-<uuid>", preset=assistant,
                    agentOptions={ provider:seagull-cloud, model:seagull-relay, agentId:assistantId })
      followup(deployPrompt)
  → 助理用 skill_get 加载 rock-config-codex → 写 codex config.toml → 重启 daemon → 冒烟
  → recordDeployEvent → settleDeploy → deployments.json（status: deployed/failed）
```

> ⚠️ 关键教训：老版部署技能的「冒烟」是 **curl 打 relay（内联 key）**，不是真实 codex 调用，
> 所以「部署成功」无法证明 codex 能跑通（假阳性）。

### 3.3 relay 身份（`agentId`）流转

```
AgentOptions.agentId（创建 agent 时传入，Rock 特有 = Seagull agent-bot id）
  → agent-loop/src/agent.ts:747  把 agentId 盖上「主请求」 GenerateOptions.agentId
  → cloud-llm-adapter 读 options.agentId 拼 relay URL /v1/bots/{agentId}/...
  → 子智能体 providers 读父 agent 的 agentOptions（parentAgentOptionsForDelegation），
    其中 codex 取父的 model 作为 codex 线程模型
```

**只盖主请求，辅助请求不盖**：会话标题生成（`session-title-llm`）继承了 agent 的 route（seagull-cloud）
但 `GenerateOptions` 不带 `agentId`，于是被 cloud-llm-adapter 拒掉，产生
`relay route requires an agent-bot id`（本次排查中最早看到的噪声，非根因）。

### 3.4 会话标题生成（噪声源，注意与真实故障区分）

```
base bundle 注册 session-title-first-prompt-llm（automatic: first-prompt，无 provider/model 配置）
  → 首个用户消息触发标题生成
  → 继承 agent 的 request/header route（seagull-cloud / kimi-k3）
  → executeSessionTitleLlm 构造 GenerateOptions 不带 agentId
  → cloud-llm-adapter relay 校验失败 → "relay route requires an agent-bot id"
  → session-title 捕获为 warning，回退到确定性标题（非致命）
```

---

## 4. 协议 / 约定

- **relay 路径约定**：`/v1/bots/{agentBotId}{pathSuffix}`，`pathSuffix ∈ {/messages, /responses, /chat/completions}`。
- **wire protocol → codex `wire_api` 映射**：`openai-responses→responses`、`chat-completions→chat`、`anthropic-messages` codex 不支持。
- **cloud-llm-adapter 出站**直连云端 proxy：`{baseUrl}/v1/bots/{agentId}{pathSuffix}`。
- **relay 认证**：入站需 `Authorization: Bearer {relay key}`（或 `x-api-key`）；**401 不写日志**。
- **codex 配置**：`[model_providers.X]` 的 `env_key`（引用环境变量）或 `experimental_bearer_token`（直写 key）；
  codex 版本 0.173 的 `ModelProviderInfo` 已含 `experimental_bearer_token` 字段。
- **agentId 是 Rock 特有 relay 身份**，只盖主请求；标题 / 压缩等辅助请求历史上有漏盖问题。

---

## 5. 配置要点

| 配置 | 默认 / 位置 | 说明 |
|---|---|---|
| `ROCK_BOT_STORE` | `../.rock/bots.json` | 本地 bot 列表 |
| `ROCK_CLAIM_FILE` | `../.rock/claims.json` | claims 本地降级 |
| relay key | `../.rock/relay-key.json` | loopback 中继入站 key |
| relay 端口 | `4090` | 外部工具 base_url 指向它 |
| codex config | `~/.codex/config.toml` | model / model_provider / model_providers.X |
| codex daemon socket | `~/.codex/app-server-control/app-server-control.sock` | socket transport 连接点 |
| codex 线程历史 | `~/.codex/thread_history_1.sqlite`（表 `thread_turns.error_json`） | 失败 turn 的持久化错误详情 |

---

## 6. 排查速查表（现象 → 根因 → 位置）

| 现象 | 根因 | 关键位置 |
|---|---|---|
| `relay route requires an agent-bot id`（辅助请求，messageCount=1） | 标题生成没盖 agentId（噪声，非致命） | `session-title-llm/src/index.ts` |
| `Product subagent failure (... category: product-error)` | codex turn 报 `codexErrorInfo ∈ {badRequest, other, threadRollbackFailed}` | `subagent-codex/src/wire.ts#failureInfo` |
| codex turn `Missing environment variable: X` | daemon 读不到 `env_key` 引用的环境变量 | `~/.codex/thread_history_1.sqlite` 的 `thread_turns.error_json` |
| 调试时 `llm-relay-logs.jsonl` 0 新请求 | codex 在发请求前失败（缺 key / 配置错） | 二分定位：relay 入站日志 vs codex 出站 |
| 部署「成功」但调试失败 | 部署冒烟是 curl 不是真实 codex 调用（假阳性） | `app/data/seed/skills/rock-config-codex.md` 健康检查 |

---

## 7. 关键文件索引

**Rock 仓库（`workspace/rock/`）**
- `packages/rock/rock-bot-manager/src/index.ts` — bot 控制器 + 部署/调试两条 session 启动链
- `packages/rock/rock-bot-manager/src/{service,store,types,unify,proxy,tool-preset}.ts`
- `packages/rock/seagull-identity/src/service.ts`
- `packages/rock/cloud-llm-adapter/src/adapter.ts`
- `packages/rock/rock-llm-relay/src/{relay,key-service}.ts`
- `packages/subagent/subagent-codex/src/{index,run,daemon,wire}.ts`
- `packages/bundle/rock-app/cordis.patch.yml` — Rock 组合（llm-cloud / llm-relay / subagent-codex / rock-bot-manager / 各 thin-relay preset）
- `packages/core/agent-loop/src/agent.ts` — 主请求盖 `agentId`
- `packages/session/session-title-llm/src/index.ts` — 标题生成（漏盖 agentId 的噪声源）

**Seagull 仓库（根）**
- `app/data/seed/skills/rock-config-codex.md` — codex 部署技能（写 config.toml + 重启 daemon + 冒烟）
- `app/data/seed/skills/rock-config-{dsh,opencode}.md` — 其他执行器部署技能
- `app/data/seed/teams/software-team/bot.json` — 云端 bot seed（「架构师」等）

---

## 8. 相关文档入口（排查前先查）

> 按 AGENTS.md「先查文档再扫代码」：排查本领域问题前，先扫下面这些现成文档，
> 已覆盖的架构 / 契约直接复用，不要从源码重推。

### 功能文档（`docs/feature/`）

| 文档 | 覆盖内容 |
|---|---|
| `AGENT_BOT.md` | bot 功能总入口（含需求追溯 + 相关文档索引） |
| `ROCK_ONBOARDING.md` | Rock 首次接入 / connector key |
| `CONNECTOR.md` | 连接器 / claims 同步 |

### 技术文档（`docs/technical/`）

| 文档 | 覆盖内容 |
|---|---|
| `ROCK_CODEX_DAEMON_ACCESS.MD` | **codex daemon socket 接入契约**（传输/协议/配置/生命周期 + relay base_url → 4090），本次最相关 |
| `ROCK_OPENCODE_ACCESS.MD` | opencode v2 REST + Basic 鉴权接入契约 |
| `ROCK_DSH_ACCESS.MD` | dsh 执行器接入 |
| `ROCK_DSH_WEB_REMOTE_API.MD` | dsh web remote API 接入 |
| `ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD` | connector client 的 DSH 扩展 |
| `LLM_PROXY_ROUTING_AND_QUOTA.MD` | LLM proxy 路由 / 配额 |
| `LLM_WIRE_PROTOCOL_AGENT_LEVEL.MD` | wire protocol（agent 级） |
| `LLM_LOG_FORWARD_LOG.MD` | LLM 转发日志（relay forward log） |

### 方案文档（`docs/plan/`）

| 文档 | 覆盖内容 |
|---|---|
| `ROCK_BOT_DEPLOY_UI_PLAN.md` | bot 部署 UI / 部署流程 |
| `ROCK_BOT_MANAGER_UI_ALIGN_PLAN.md` | bot manager UI 对齐 |
| `ROCK_BOT_LLM_PROXY_DRAWER_PLAN.md` | bot LLM proxy 抽屉（清单展示） |
| `ROCK_BOT_REFRESH_AND_MODEL_CHANGE_PLAN.md` | bot 刷新 / 模型变更检测 |
| `ROCK_RUNNER_DEBUG_PLAN.md` | runner 调试 |
| `ROCK_LLM_RELAY_FORWARD_LOG_PLAN.md` | relay 转发日志 |
| `ROCK_CONNECTION_CONFIG_PLAN.md` | 连接配置 |

> 免检索入口：先读 `ROCK_BOT_FIXED_FACTS.MD`（固定事实速查，读一次就够）；
> 本文档（详细代码逻辑 / 分析路径）与 `ROCK_BOT_DEBUG_DIAGNOSIS.MD`（排查方法论）按需配合使用。
