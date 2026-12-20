# 架构设计文档（Seagull 云 + Rock 端 + 多端 Runtime）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | ARCHITECTURE（文件名即标识） |
| 所属项目 | Seagull（含 `workspace/rock` 孵化子项目） |
| Agent Name | dsh |
| Agent Session | session-67804ed4-af5b-471e-9ff7-0d2af41c76d4 |
| 创建日期 | 2026-11-11 |
| 最后更新 | 2026-12-18 |

## 1. 定位

本文是 Seagull 系统的**总架构文档**，回答三个问题：

1. **Seagull 前后端 + Rock + 外部 Agent（DSH / OpenCode / Codex / 其他）之间是什么关系？**
2. **LLM 请求在「Rock ↔ Seagull」之间如何转发（核心设计）？**
3. **代码库整体结构长什么样（seagull / rock / workspace）？**

一句话概括：

> **Seagull 是「Agent 控制平面」（云端，不直接执行），Rock 是「本地执行工作台」（ConnectorClient，DSH fork），把云端虚拟席位（agent bot）经「认领 + 绑定」落到员工个人电脑上，由真实执行器（Codex / DSH / OpenCode / Claude Code 等）干活；LLM 调用全程经「Rock 中转 → Seagull 云端 Proxy」回流，保证角色、记忆、额度、模型路由的云端闭环。**

## 2. 系统全景：云 + 端

系统由「**云端控制平面（Seagull）** + **本地执行工作台（Rock）** + **真实执行器**」三层组成。

```text
┌─────────────────────────── Seagull 云端（控制平面）───────────────────────────┐
│                                                                              │
│  Frontend (React+TS, :3000)                                                  │
│       │ HTTP / WebSocket                                                     │
│       ▼                                                                      │
│  Gateway (:3100) ────┬──► Agents (:3002)   ── LLM Proxy / ConnectorGateway    │
│                      │        │              (connectors/llm-proxy,           │
│                      │        │               connectors/gateway,             │
│                      │        │               seat-claim, connector-client,   │
│                      │        │               runtime, proxy, memory)         │
│                      │        │                                              │
│                      ├──► Legacy (:3001) ── auth/hr/meetings/projects/...    │
│                      ├──► WS (:3003)      ── Redis Pub/Sub 推送               │
│                      └──► Channel (:3006) ── 飞书等外部渠道                    │
│                                                                              │
│  MongoDB / Redis                                                             │
└──────────────────────────────────────────────────────────────────────────────┘
        ▲ 上报 / LLM 转发 / 反向任务推送（HTTP，connector key / agent key）
        │
┌───────┴──────────────────── Rock 本地端（员工电脑，DSH fork）──────────────────┐
│                                                                              │
│  Rock = DeepSeek Harness fork + 专属插件（packages/rock/*）                    │
│  · agent-loop 多条目：每个 agent bot = 一个 agent 条目（thin relay 委派器）      │
│  · seagull-identity      认领 ∪ 本地自定义 bot → 渲染 agent 条目                │
│  · cloud-llm-adapter     委托器主请求 → 直连云端 Proxy(:3100)                  │
│  · rock-llm-relay        loopback 中继(:4090) → 外部执行器的 base_url 指向它    │
│  · gateway-reporter      事件出站上报（离线 SQLite 缓冲补传）                   │
│  · rock-bot-manager      bot 绑定/部署/调试控制台                              │
│  · rock-observability    本地 session 轮/步/token 观测                          │
│                                                                              │
│  subagent 委派器：subagent-{codex, dsh-sdk, dsh-remote, opencode,             │
│                    claude-code, acp}（把任务交给真实执行器）                    │
└──────────────────────────────────────────────────────────────────────────────┘
        │ spawn / socket / REST / stdio（绑定 toolType）
        ▼
┌──────────────────────── 真实执行器（本地已装 agent 工具）──────────────────────┐
│  Codex（daemon socket / stdio） · DSH（stdio SDK / web Remote API）            │
│  OpenCode（REST + Basic） · Claude Code · ACP · 其他                          │
│                                                                              │
│  它们的 LLM base_url 都指向 Rock 内网 relay(:4090)，模型调用经 Rock 溯源后      │
│  转发到云端 Proxy，因此执行器无需感知 Seagull 的额度/记忆/路由。                 │
└──────────────────────────────────────────────────────────────────────────────┘
```

## 3. 核心概念

| 概念 | 含义 | 位置 |
|---|---|---|
| **agent bot** | Seagull 注册的 agent 成员（岗位/角色/席位），**本身无执行能力** | 云端 |
| **人类员工** | 认领 agent bot 的团队成员，是 bot 的「执行者」 | 团队 |
| **认领（claim）** | 员工认领 agent bot，建立 `bot ↔ 员工` 绑定（排他、离线不解除） | 云端 `seat_claims` |
| **绑定（binding）** | `agent bot ↔ 本地工具`（Codex/DSH/OpenCode/…）映射，由员工配置 | 本地 |
| **ConnectorClient** | 员工工作台 = **Rock**，承载认领的 agent bot | 个人电脑 |
| **ConnectorGateway** | 云端网关：接收上报 + 反向推送 + 下发认领 | 云端 Agents 服务 |
| **LLM Proxy** | 云端 OpenAI-compatible 转发端点，8 步流水线（鉴权→渠道→额度→记忆→路由→转发→usage） | 云端 Agents 服务 |
| **执行器 / agent 工具** | 真实执行引擎（Codex / DSH / OpenCode / …） | 本地 |

> 认领的等价关系：**分配给 agent bot C 的任务 ⟺ 分配给认领 C 的员工 A**。详见 `docs/product/CONNECTOR_CLIENT_AND_GATEWAY.md`。

## 4. Seagull 云端（控制平面）

### 4.1 前后端 + 微服务拓扑

Seagull 是前后端分离 + 后端 Nest Monorepo 多应用架构（应用定义见 `app/backend/nest-cli.json`）。

| 服务 | 端口 | 全局前缀 | 职责 |
|---|---|---|---|
| `frontend` | 3000 | — | React 18 + Vite + Tailwind；页面见 `app/frontend/src/pages/*`（Agents / Meetings / Memos / RockManagement / Usage / …） |
| `gateway` | 3100 | `/api` | 统一入口、鉴权、请求签名、路由分发、操作日志 |
| `agents` | 3002 | `/api` | **核心执行能力**：Agent/Tools/Models/Providers/Skills/Memos/Runtime/Prompt-Registry/Inner-Message + **connectors**（LLM Proxy / ConnectorGateway / seat-claim / connector-client）+ proxy（上游适配器）+ memory |
| `ws` | 3003 | `/ws` | WebSocket 网关，订阅 Redis channel 转发前端 |
| `legacy` | 3001 | `/api` | 未拆分模块（auth/hr/employees/meetings/message-center/projects/scheduler/api-keys/…） |
| `channel` | 3006 | `/api` | 消息通道聚合（飞书等） |

- 前端 HTTP 统一走 Gateway `http://localhost:3100/api`；WS 连接 `ws://localhost:3003/ws`。
- Gateway 用 `x-user-context` + `x-user-signature`（HMAC）向下游服务签名透传身份。
- 路由分流与迁移细节见 `docs/architecture/MICROSERVICES_MIGRATION.md`。

### 4.2 LLM Proxy（云端 LLM 转发端点）

实现于 `apps/agents/src/modules/connectors/llm-proxy/`，是云端唯一的 LLM 转发入口：外部 agent 把 `base_url` 指向 Seagull、`api_key` 填对应 key 即可零改造接入。支持 **3 种 wire 协议**（SSE 流式 / 非流式均透传）：

| 协议 | 直连端点（agent key） | Rock 中转端点（connector key） |
|---|---|---|
| OpenAI Chat Completions | `POST /v1/chat/completions` | `POST /v1/bots/:agentBotId/chat/completions` |
| OpenAI Responses | `POST /v1/responses` | `POST /v1/bots/:agentBotId/responses` |
| Anthropic Messages | — | `POST /v1/bots/:agentBotId/messages` |

处理流水线（8 步，`llm-proxy.service.ts` 已实现，额度/记忆/路由均已接线）：

```
鉴权(key→agentId) → 会话归属 → 渠道解析(解密 Provider apiKey) →
额度校验(checkQuota) → 记忆注入(memoryRouter 拼 system 前缀) →
模型路由(routeModel: tier+scenario→档位) → 转发上游(ProxyService 适配器) → usage 回收
```

> 中转路径的详细设计（两条出站路径 / 溯源 header / 鉴权分层）见 §7；额度策略 / 档位表 / 记忆注入格式的细化规则见 `docs/technical/LLM_PROXY_ROUTING_AND_QUOTA.MD`。

## 5. Rock 本地端（执行工作台，DSH fork）

### 5.1 定位

`workspace/rock/` 是 **DeepSeek Harness（DSH）的 fork**（独立 git 仓库，`clone deepseek-ai/deepseek-harness`，分支 `master`），在 DSH 本体之上新增两类包，构成「本地执行工作台」：

- `packages/rock/*`：Rock 专属插件（出站 LLM 路由、loopback 中继、bot 管理、身份认领、观测、任务）。
- `packages/subagent/subagent-*`：外部执行器委托器。

### 5.2 关键扩展包

| 包 | 职责 |
|---|---|
| `rock/seagull-identity` | 合并「云端认领 SeatClaim ∪ 本地自定义 BotDefinition」→ 渲染 agent-loop 多条目 + 绑定工具 |
| `rock/cloud-llm-adapter` | 出站 LLM 路由：实现 `LlmAdapter`，按 bot 的 provider 直连云端 Proxy 或官方 API |
| `rock/rock-llm-relay` | loopback 中继（`127.0.0.1:4090`）：外部执行器的 `base_url` 指向它，注入溯源后转发云端 |
| `rock/gateway-reporter` | 订阅 session 事件 → 出站批量上报云端 ConnectorGateway（离线 SQLite/JSONL 缓冲补传） |
| `rock/rock-bot-manager` | bot 注册/绑定/部署/调试控制器（`BotDefinition` 持久化 + 热生效） |
| `rock/rock-observability` | 本地可观测面板（哪个 bot / 哪个 session / 多少轮/步/token） |
| `rock/rock-tasks` · `rock/rock-project-manager` · `rock/rock-tool-inventory` · `rock/rock-heartbeat` · `rock/rock-log-store` · `rock/rock-console` · `rock/rock-onboarding` · `rock/rock-skill-get` · `rock/rock-preset` · `rock/rock-workspace` | 任务面板 / 项目同步 / 工具探测 / 心跳 / 日志 / 控制台 / 入职引导 / skill 拉取 / preset / 工作区 |
| `subagent/subagent-codex` | Codex 委托：`stdio`（spawn）或 `socket`（daemon control socket，`ws+unix://`） |
| `subagent/subagent-dsh-sdk` | DSH 委托（stdio 子进程，`dsh --profile sdk` JSON-RPC） |
| `subagent/subagent-dsh-remote` | DSH 委托（非子进程：连常驻 `dsh web` Host，Typert HTTP/WS Remote API） |
| `subagent/subagent-opencode` | OpenCode 委托（REST + Basic 鉴权，读 `service.json` 发现） |
| `subagent/subagent-claude-code` · `subagent/subagent-acp` | Claude Code / ACP 委托 |

### 5.3 委派器化（thin relay）

每个 agent bot 映射为 `agent-loop` 的一个 agent 条目，**唯一工具 = `tool-subagent`**（provider 指向绑定执行器），persona 声明「只委派、不思考」；parent 的最小调度 call 也走云端（provider `seagull-cloud`、model `seagull-relay`）。per-tool preset：`rock-codex` / `rock-dsh-remote` / `rock-opencode`，未知绑定回退 `codex`。

> 扩展点与契约冻结明细见 `docs/technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD`；代码逻辑与排查路径见 `docs/guide/ROCK_BOT_FEATURE_MAP.MD`。

### 5.4 配置与数据目录（查会话 / 读配置的入口）

Rock 有**三处相互独立的目录**，排查时别混淆：

**① `~/.rock/`（`$DSH_HOME`，DSH fork 本地数据目录）—— 会话内容在这里：**

| 子目录 | 内容 |
|---|---|
| `sessions/<cwd>/` | **会话数据**。按工作目录分目录，目录名 = cwd 路径把 `/` 替换为 `-`、两端加 `--`（如 `--Users-van-Workspace-seagull-workspace-projects-news--`） |
| `storages/` | SQLite / JSON 存储（`workspace.json`、`session_projcache/`） |
| `profiles/` | DSH profiles（`headless/`、`rock/`） |
| `logs/` | 启动日志（`startup-*.log`） |
| `.credentials.yaml` · `.anonymous-user-id` | 凭据 / 匿名身份 |

**② Rock 运行时状态目录（rock 仓库 `../.rock/`，即 `workspace/.rock/`）—— 配置 / 密钥 / 日志：**

| 文件 | 内容 |
|---|---|
| `workspace.json` / `projects.json` / `project-dirs.json` | 工作区根路径 / 项目镜像 / 每项目目录 override |
| `bots.json` / `bindings.json` / `deployments.json` / `claims.json` | 本地 bot / bot↔工具绑定 / 部署状态 / 认领降级 |
| `connector-key.json` / `relay-key.json` | connector key / loopback 中继 key |
| `llm-adapter-logs.jsonl` / `llm-relay-logs.jsonl` / `events.jsonl` | 委托器出站 LLM 日志 / 中继转发日志 / 事件缓冲 |
| `tool-connections.json` / `tool-inventory.json` / `archive-index.json` | 工具连接 / 工具探测 / 任务归档索引 |

> 插件默认路径以 `../.rock/` 为基准（如 `rock-bot-manager` 的 `storePath: ../.rock/bots.json`、`rock-onboarding` 的 `keyPath: ../.rock/connector-key.json`），即相对 rock 启动目录。

**③ 工作区根（任务归档树，默认 `~/Documents/SeagullWorkspace`，由 `workspace.json.rootPath` 决定）：**

```text
<root>/
├── .tasks/<taskId>.jsonl              # 全局任务归档（无项目）
└── projects/<slug|id>/
    └── .tasks/<taskId>.jsonl          # 项目任务归档
```

- 每个归档是 append-only JSONL：`task` 头 → `task.definition` → `run.start` → 会话事件（`tool.call`/`tool.result`/`step.start`/`step.end`/`turn.start`/`turn.end`/`assistant.message`）→ `run.end` → `task.receipt`。
- 项目目录名取项目 slug，否则用 projectId；`project-dirs.json` 可把某项目 `.tasks` 重定向到别处。
- 任务历史扁平索引 = `archive-index.json`（含 status / receipt 缩略图）。

## 6. Runtime：多端执行

「runtime」在系统中分**两端**，共同构成「agent 任务的实际执行面」：

### 6.1 云端内建 Runtime（Seagull 自己的执行）

`apps/agents/src/modules/runtime/`：run 生命周期编排（`start` / `tool-event` / `complete` / `fail`，契约见 `runtime-run.contract.ts`）、持久化、行为评价（`agent-run-score`）、工具调用轨迹（`runtime-action-log`）、lifecycle hooks（`hook-pipeline`/`hook-registry`）、memo 快照队列。它在 Connector SPI 里以 `internal` connector（`in-process`）形态接入，与外部执行器走同一套 `AgentConnector` 接口。

### 6.2 本地外部执行器（经 Rock 委派）

真实执行发生在员工本地，由 Rock 的 `subagent-*` 委派器驱动：

| 执行器 | 传输 | 会话可见性 |
|---|---|---|
| Codex | daemon socket（`ws+unix://`，常驻） / stdio | 落共享 daemon 存储，TUI/Desktop 可见可续 |
| DSH | stdio SDK（子进程） / web Remote API（Typert，常驻 Host） | SDK=独立 runtime 不可见；Remote=落共享 Host，Web GUI 可见 |
| OpenCode | REST + Basic（常驻 server） | 落 server 存储，UI 可见可续 |
| Claude Code / ACP | 子进程 / ACP | — |

> 各执行器接入契约：`docs/technical/ROCK_CODEX_DAEMON_ACCESS.MD` / `ROCK_DSH_ACCESS.MD` / `ROCK_DSH_WEB_REMOTE_API.MD` / `ROCK_OPENCODE_ACCESS.MD`。

## 7. 核心设计：Rock + Seagull LLM 转发

这是整套架构的「命脉」。Seagull 的额度、记忆注入、模型路由全部发生在云端 Proxy，因此**任何 LLM 请求都必须回流云端**——包括外部执行器自己发起的模型调用。设计上拆成**两条出站路径**：

```text
① 委托器主请求（Rock 内部）
   delegator agent ──► cloud-llm-adapter ──► 云端 Proxy(:3100)
                     /v1/bots/{agentId}{pathSuffix}  （直连，需 agentId）

② 外部执行器请求（Codex/DSH/OpenCode 自身发起的模型调用）
   执行器 ──► rock-llm-relay(:4090) ──► 云端 Proxy(:3100)
             /v1/bots/{agentBotId}{pathSuffix}  （loopback 中继）
```

### 7.1 路径 ① 委托器主请求

- `cloud-llm-adapter` 实现 DSH 的 `LlmAdapter`，把 DSH `GenerateOptions` 翻译成 OpenAI-compatible `/v1/chat/completions`（或 Responses / Anthropic Messages）请求。
- **relay 路由强制要求 `GenerateOptions.agentId`**（Rock 特有 = Seagull agent-bot id），缺失即报 `relay route requires an agent-bot id`（标题生成等辅助请求不含 agentId，会被拒，属已知噪声）。
- relay URL：`{baseUrl}/v1/bots/{agentId}{pathSuffix}`；协议优先级 `anthropic-messages > openai-responses > chat-completions`。

### 7.2 路径 ② 外部执行器 loopback 中继

- 外部执行器（Codex / DSH / OpenCode）的 provider `base_url` 被**部署技能**（`rock-deploy-bot-codex/dsh/opencode`）写成 `http://127.0.0.1:4090/v1/bots/{agentBotId}`。
- `rock-llm-relay`（监听 4090）解析 `/v1/bots/{agentBotId}{pathSuffix}` → 查 `seagull-identity` 认领关系 → 注入 connector key + 溯源 header → 转发 `${cloudBaseUrl}/v1/bots/{agentBotId}{pathSuffix}` → SSE 透传回执行器。
- 入站鉴权用 relay key（`sk-rock-...`，落 `relay-key.json`）；401 直接返回不写日志。

### 7.3 统一 relay 路径约定 + 溯源 header

路径约定（两条路径共用）：

```
/v1/bots/{agentBotId}{pathSuffix}   pathSuffix ∈ {/messages, /responses, /chat/completions}
```

溯源 header（`X-Seagull-*`，云端 `extractProvenance` 解析；经 Rock 转发时 `X-Seagull-Relayed: true`）：

| Header | 含义 |
|---|---|
| `X-Seagull-Agent-Bot-Id` | agent bot（从 base_url 路径解析） |
| `X-Seagull-Employee-Id` | 认领员工（查 seagull-identity） |
| `X-Seagull-Connector-Client-Id` | Rock 实例 |
| `X-Seagull-Relayed: true` | 经 Rock 转发 |
| `X-Rock-Session-Id` | Rock 会话 id |
| `X-Session-Id` / `X-Conversation-Id` | 外部执行器会话 id |

### 7.4 鉴权分层（三层 key）

| Key | 前缀 | 层级 | 用途 |
|---|---|---|---|
| connector key | `sk-connector-` | 员工级 | Rock 客户端身份（`resolveClientByKey` → `{clientId, employeeId}`） |
| agent key | `sk-agent-` | agent 级 | LLM Proxy 直连（`resolveAgentByKey` → `agentId`）；工具执行 / MCP 唯一凭证（2026-12-15 收敛） |
| relay key | `sk-rock-` | 本地 loopback | `rock-llm-relay` 入站鉴权 |
| （project key） | `sk-proj-` | 项目级 | 项目级网关认证（不可用于工具执行 / MCP，调用返回 401） |

### 7.5 云端流水线（转发后）

云端 `llm-proxy.service.ts` 对 `bot` 路径请求执行：connector key 已在 controller 解析出 `employeeId` → **ownership 校验**（员工是否认领该 bot，否则 403 `does not own bot`）→ 定位 agent → 走 8 步流水线（额度 `checkQuota` → 记忆 `memoryRouter` → 模型 `routeModel` → 上游 `ProxyService` → usage 回收），并把 `llm.routed` 等事件落 llm_log。

### 7.6 一次 bot 执行的完整时序

```text
云端 Seagull 分配任务给 agent bot C
  → ConnectorGateway 查认领：bot C 由员工 A 认领
  → 反向推送任务到员工 A 的 Rock
  → Rock 查绑定：bot C 绑定 Codex
  → agent-loop 以 thin-relay 条目启动（provider=seagull-cloud, agentId=bot C）
      ① 主请求：cloud-llm-adapter → 云端 Proxy（额度/记忆/路由）
      ② 委派：tool-subagent → subagent-codex（socket 连 Codex daemon）
         Codex 自身模型调用 → rock-llm-relay(4090) → 云端 Proxy
  → 执行过程事件 → gateway-reporter 批量上报云端 ConnectorGateway
  → 云端落 action-logs / usage → 记忆整理 + 行为评价
```

## 8. 事件回流与闭环

- Rock 侧 `gateway-reporter` 订阅 `dsh-session` 事件流，把四类事件（`session.*` / `llm.*` / `tool.*` / `step.*`）映射为 `RockReportEvent`（复用 `AGENT_CONNECTOR_PROTOCOL.MD` §6.2 schema + 溯源字段 `employeeId`/`connectorClientId`/`relayed`）。
- 出站 `POST /v1/connectors/report`（批量 + `eventId` 幂等），断网时本地 SQLite/JSONL 缓冲、恢复后按序补传。
- 云端 ConnectorGateway 做认领校验后路由：`llm.usage` → usage 聚合；`tool.call/result` → action-logs；`step/run.complete` → 记忆抽取 + 行为评价（`agent_run_scores`）。

## 9. 项目结构

项目结构已独立成文档（每个会话开发前先读）：[`docs/architecture/PROJECT_STRUCTURE.md`](PROJECT_STRUCTURE.md)。

一屏速览：

```text
seagull/                          # 根仓库（云端）
├── app/                          # 前端 + 后端 Nest Monorepo（gateway/agents/ws/legacy/channel）+ seed
├── docs/                         # 文档体系
├── deploy/ · docker-compose.yml · data/
└── workspace/
    ├── rock/                     # Rock（DSH fork，独立 git 仓库）
    │   ├── packages/rock/        # Rock 专属插件（cloud-llm-adapter / rock-llm-relay / …）
    │   └── packages/subagent/    # 外部执行器委托器（codex / dsh / opencode / …）
    ├── .rock/                    # Rock 运行时数据（日志/状态/密钥）
    ├── .rock-bat/                # 另一个 Rock 实例的运行时数据
    └── projects/                 # 项目工作区（news / onboarding / seagull）——执行目录
```

## 10. Bot 会话场景与身份能力（功能设计 plan 必读）

> 🔒 **功能设计相关 plan 必读**：凡 plan 涉及 bot 会话、身份注入、工具可用性、项目/目录权限、LLM 链路改造，必须先读本节 + `docs/product/POSITIONING.md`，避免按错误的心智模型设计（如默认「选了 bot 渠道就有身份/工具」）。

### 10.1 三种会话场景（A / B / C）

一个 bot 的会话有且仅有三种启动方式，身份与工具可用性各不相同：

| 场景 | 启动方式 | 是否有 bot 身份 | 工具是否可用 | 项目 token 要求 |
|---|---|---|---|---|
| **A** | Rock 派发任务（`rock-tasks.runTask` 拉起 session） | ✅ 是（`agentBotId` + `bot-{no}` 身份 skill） | ✅ 是 | 项目 bot：派发时注入 token；全局 bot：派到项目任务时注入 token（声明工作项目） |
| **B** | 主动发起：激活 `bot-{no}` 身份 skill + 选该 bot 的 agent 渠道 | ✅ 是 | ✅ 是 | 项目 bot：身份 skill 第一步生成 token，relay 宽限 7 次 LLM 请求 |
| **C** | 主动发起：只选该 bot 的 agent 渠道、**不激活**身份 skill | ❌ 否（纯 LLM 中转） | ❌ 否 | 项目 bot：relay 立即拒绝；全局 bot：无 token 放行 |

- 身份 skill（`bot-{no}`，`perBotIdentity: true` + `deployToExecutor: true`）只在 A/B 场景存在；它既是「我是谁」的身份入口，也是 MCP 工具（`seagull-{no}`）挂载的前提。
- C 场景没有身份 skill → 没有 bot 身份、没有工具，只是「借该 bot 的渠道走 LLM 中转」。

### 10.2 全局 bot vs 项目专属 bot 能力矩阵

| 归属 | 场景 A（Rock 派发） | 场景 B（身份 skill 主动发起） | 场景 C（仅渠道、无身份 skill） |
|---|---|---|---|
| **全局 bot**（`projectId` 空） | 可执行全局任务 + 任意项目任务；派项目任务时注入 token 声明工作项目 | LLM 无需 token 放行；MCP 工具仍需生成 token（默认 key）+ 显式注册 | 放行（无身份 / 无工具的纯中转） |
| **项目专属 bot**（`projectId` 非空） | 只能执行本项目任务（派发前归属校验，跨项目 / 全局任务拒绝）；派发时注入项目 token | 需先生成项目 token（身份 skill 默认第一步；relay 宽限 7 次 LLM 请求） | 被 relay 拒绝（`project_token_required` / `project_token_invalid`） |

关键约束（详见 `docs/plan/BOT_PROJECT_PERMISSION_PLAN.md`（PLAN-0301）与 `REQ-0239~0242`）：

- 项目 token = `[SEAGULL-BOT-AUTH v1 project=… bot=… agentName=… agentSessionId=… ts=… sig=…]`，由项目 `botAuthKey` 派生的 HMAC-SHA256（负载 `<projectId>|<botNo>|<agentName>|<sessionId>|<ts>`，TTL 24h、时钟容忍 ±5min）；由项目目录 `.seagull/project.json` 里的 key 生成，把「bot 能用」绑定到「会话在项目工作目录内」。
- relay（`rock-llm-relay`）在转发前校验：项目 bot 无 token 且无身份 skill → 立即 401/403；有身份 skill → 宽限 7 次；全局 bot 无 token 放行、带 token 则校验并声明项目。工具调用（MCP）改走 relay，须先经 `seagull_register_bot_session` 显式注册 token，再按 `botSessionAuth` 查登记表放行。
- 完整机制（token 签名 / relay MCP / 会话指纹 `rock-relay-{uuid}` / 项目访问能力）见 `docs/technical/BOT_SESSION_AUTH_TOKEN_GATE.MD`。

### 10.3 红线：不修改 Agent 执行器逻辑

> 产品定位 `docs/product/POSITIONING.md` §2.2 明确「不做」；`AGENTS.md`「功能边界」进一步收紧为强制。

- **不修改 Agent 执行器代码**（DSH / Codex / OpenCode / Pi 等执行引擎本体）。
- 所有功能只允许落在三处：**seagull 云端 + rock 本地工作台 + 执行器配置**（profile / config / skill 等部署配置）。
- 权限 / 约束类需求先确认能否在这三处内闭环；不能闭环的回到设计层解决，**不得以「改执行器内核」作为实现方案**。
- 典型正确落点：项目目录约束 → relay token 门禁（不碰执行器）；身份 / 工具 → 身份 skill + MCP 配置（不碰执行器）。

## 11. 关联文档

- 产品定位 / 认领模型：`docs/product/POSITIONING.md`、`docs/product/CONNECTOR_CLIENT_AND_GATEWAY.md`、`docs/product/DECISIONS.md`
- 微服务迁移细节：`docs/architecture/MICROSERVICES_MIGRATION.md`
- Rock DSH 扩展：`docs/technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD`
- 执行器接入契约：`docs/technical/ROCK_CODEX_DAEMON_ACCESS.MD` / `ROCK_DSH_ACCESS.MD` / `ROCK_DSH_WEB_REMOTE_API.MD` / `ROCK_OPENCODE_ACCESS.MD`
- LLM Proxy / 接入协议：`docs/technical/LLM_PROXY_ROUTING_AND_QUOTA.MD` / `docs/technical/AGENT_CONNECTOR_PROTOCOL.MD`
- Rock 代码逻辑：`docs/guide/ROCK_BOT_FEATURE_MAP.MD`
