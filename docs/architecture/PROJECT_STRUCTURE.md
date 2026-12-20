# 项目结构说明（seagull / rock / workspace）

> ⚠️ 现状快照：本页复述当前目录/包结构，可能滞后于实际代码，**以代码为准**。

> 🔀 **Rock 迁移说明（2026-12-12）**：Rock 仓库已从 `workspace/rock` **迁移到根目录 `rock/`**（与 `app/`、`docs/` 同级）。历史文档 / 任务记录中出现的 `workspace/rock`（含绝对路径 `seagull/workspace/rock`）请一律按 `seagull/rock`（即根目录 `rock/`）理解。`workspace/.rock` 与 `workspace/projects` 仍保留在 `workspace/` 下（onboarding 设定的工作区根）；其锚定方式正在重构：将由工作区根推导 `.rock`/`projects`、`workspace` 指针移入 `~/.rock`（见 REQ-0224）。

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PROJECT_STRUCTURE（文件名即标识） |
| 所属项目 | Seagull（含根目录 `rock/` 孵化子项目，原 `workspace/rock`） |
| Agent Name | dsh |
| Agent Session | session-67804ed4-af5b-471e-9ff7-0d2af41c76d4 |
| 创建日期 | 2026-12-06 |
| 最后更新 | 2026-12-12 |

## 1. 定位

本文是 Seagull 系统的**项目结构速查**，供每个会话开发前先建立「代码在哪里」的心智模型。总架构与「云 + 端」关系见 [`ARCHITECTURE.md`](ARCHITECTURE.md)。

一句话：**根目录 `seagull/` 是云端仓库；根目录 `rock/` 是本地执行工作台（DSH fork，独立 git 仓库，原 `workspace/rock`）；`workspace/.rock/` 是 Rock 运行时数据；`workspace/projects/` 是项目工作区（执行目录）。**

## 2. 顶层结构

```text
seagull/                          # 根仓库（云端）
├── app/                          # 应用代码（前端 + 后端 Nest Monorepo + seed）
├── docs/                         # 文档体系（architecture/product/technical/guide/...）
├── rock/                         # Rock（本地执行工作台，DSH fork，独立 git 仓库，原 workspace/rock）
├── workspace/                    # 子项目工作区（见 §5）
├── deploy/                       # 部署相关
├── docker-compose.yml            # MongoDB + Redis
├── data/                         # 根数据目录
├── AGENTS.md                     # AI Agent 开发协议（全局）
├── README.md · package.json · DEPENDENCIES.md
└── node_modules/ · .pnpm-store/
```

## 3. app/ —— 应用代码

```text
app/
├── frontend/                     # React 18 + Vite + Tailwind（:3000）
│   └── src/
│       ├── pages/                # 页面（Agents/Meetings/Memos/RockManagement/Usage/...）
│       ├── components/           # 组件（agent-detail/agents/mcp/ui）
│       ├── services/ · stores/ · hooks/ · lib/ · types/ · config/
│       └── App.tsx · main.tsx
├── backend/                      # Nest.js + TypeScript Monorepo
│   ├── src/                      # legacy 应用（未拆分模块，:3001）
│   ├── apps/
│   │   ├── gateway/              # 统一入口（:3100）
│   │   ├── agents/               # 核心执行 + connectors（:3002）★
│   │   ├── ws/                   # WebSocket（:3003）
│   │   └── channel/              # 消息通道聚合（:3006）
│   ├── libs/                     # 共享库（contracts/common/infra）
│   └── nest-cli.json             # 应用定义（5 个应用）
├── data/
│   └── seed/
│       ├── skills/               # 部署技能（rock-deploy-bot-{codex,dsh,opencode}.md 等）
│       └── teams/software-team/  # 团队 seed（bot.json）
├── tests/                        # Playwright E2E
├── playwright.config.ts
└── start.sh · stop.sh · reload.sh
```

### 3.1 agents 服务核心模块（`app/backend/apps/agents/src/modules/`）

| 目录 | 职责 |
|---|---|
| `connectors/` | **Connector SPI + 接入层**：`llm-proxy`（LLM 转发端点）、`gateway`（ConnectorGateway）、`seat-claim`（认领）、`connector-client`（Rock 客户端 key/心跳）、`connector-session` / `connector-event` / `connector-registry`、`internal`（内建 connector）、`contracts`（AgentConnector 接口） |
| `proxy/` | 上游 LLM 适配器（openai-compatible / anthropic / gemini / responses） |
| `runtime/` | 内建 runtime：run 编排/持久化/评分/hooks |
| `memory/` | 记忆路由（memoryRouter / scope / tier） |
| `agents/` · `providers/` · `models/` · `skills/` · `memos/` · `prompt-registry/` · `tools/` · `usage/` · `mcp/` | Agent 与模型/渠道/技能/记忆/工具/用量等核心域 |
| `agent-api-keys/` | agent 级 key（`sk-agent-`）生成/校验 |
| `opencode/` | opencode 历史硬编码接入（adapter + execution） |

## 4. docs/ —— 文档体系

| 目录 | 定位 |
|---|---|
| `architecture/` | 总架构 / 微服务迁移 / 项目结构 / 角色分层 |
| `product/` | 产品定位、决策、确定性事实（上游真相源） |
| `technical/` | 深度技术设计（接入契约 / LLM Proxy / 协议） |
| `guide/` | 决策对比 + 稳定项目知识 + 规范/指南 |
| `feature/` · `plan/` · `requirement/` · `development/` · `issue/` | 功能 / 计划 / 需求 / 开发记录 / 修复记录 |

## 5. rock/ 与 workspace/ —— 子项目工作区

```text
rock/                             # Rock（本地执行工作台，DSH fork，独立 git 仓库；原 workspace/rock，现已上移为根目录）
├── packages/
│   ├── rock/                     # Rock 专属插件（见 §5.1）
│   ├── subagent/                 # 外部执行器委托器（见 §5.2）
│   └── ...                       # DSH 本体包（core/llm/session/agent-loop/...）
├── apps/                         # cli / desktop / desktop-host / web
└── AGENTS.md                     # Rock 子项目协议（优先级高于根 AGENTS.md）

workspace/
├── .rock/                        # Rock 运行时数据（日志/状态/密钥）
├── projects/                     # 项目工作区（执行目录）
│   ├── news/                     # 新闻项目
│   ├── onboarding/               # 入职引导
│   └── seagull/                  # seagull 自身项目
└── rock.zip                      # Rock 仓库备份压缩包（未随迁移移动）
```

### 5.1 `rock/packages/rock/`（Rock 专属插件）

| 包 | 职责 |
|---|---|
| `cloud-llm-adapter` | 出站 LLM 路由（委托器主请求 → 云端 Proxy） |
| `rock-llm-relay` | loopback 中继（:4090，外部执行器 base_url 指向它） |
| `seagull-identity` | 云端认领 ∪ 本地自定义 bot → agent-loop 条目 + 绑定 |
| `gateway-reporter` | 事件出站上报（离线缓冲补传） |
| `rock-bot-manager` | bot 注册/绑定/部署/调试 |
| `rock-observability` | 本地 session 轮/步/token 观测 |
| `rock-tasks` · `rock-project-manager` · `rock-tool-inventory` · `rock-heartbeat` · `rock-log-store` · `rock-console` · `rock-onboarding` · `rock-skill-get` · `rock-preset` · `rock-workspace` | 任务面板 / 项目同步 / 工具探测 / 心跳 / 日志 / 控制台 / 入职引导 / skill 拉取 / preset / 工作区 |

### 5.2 `rock/packages/subagent/`（外部执行器委托器）

| 包 | 执行器 |
|---|---|
| `subagent-codex` | Codex（stdio / daemon socket） |
| `subagent-dsh-sdk` | DSH（stdio 子进程） |
| `subagent-dsh-remote` | DSH（web Remote API，常驻 Host） |
| `subagent-opencode` | OpenCode（REST + Basic） |
| `subagent-claude-code` | Claude Code |
| `subagent-acp` | ACP |
| `tool-subagent` / `tool-subagent-control` | 委派工具（agent-loop 的唯一工具） |

### 5.3 `workspace/.rock/`（Rock 运行时数据）

| 文件 | 内容 |
|---|---|
| `llm-adapter-logs.jsonl` | 委托器出站 LLM 请求日志 |
| `llm-relay-logs.jsonl` | loopback 中继转发日志 |
| `events.jsonl` | 事件缓冲（离线补传） |
| `bindings.json` / `deployments.json` | bot ↔ 工具绑定 / 部署状态 |
| `relay-key.json` / `connector-key.json` | 中继 key（`sk-rock-`）/ connector key |
| `projects.json` / `tool-connections.json` / `tool-inventory.json` / `workspace.json` | 项目 / 工具连接 / 工具探测 / 工作区 |
| `bots.json` / `claims.json` / `project-dirs.json` / `archive-index.json` | 本地 bot / 认领降级 / 每项目目录 override / 任务归档索引 |

### 5.4 其他 Rock 数据目录（三处，勿混淆）

| 位置 | 内容 |
|---|---|
| `~/.rock/`（`$DSH_HOME`） | DSH fork 本地数据：`sessions/<cwd>/`（**会话内容**，目录名 = cwd 把 `/` 换 `-`、两端加 `--`）、`storages/`、`profiles/`、`logs/`、`.credentials.yaml` |
| 工作区根（默认 `~/Documents/SeagullWorkspace`） | 任务归档树：`.tasks/<taskId>.jsonl` + `projects/<项目>/.tasks/<taskId>.jsonl`（append-only JSONL） |

> 完整目录策略见 `ARCHITECTURE.md` §5.4。

## 6. 关键端口速查

| 服务 | 端口 |
|---|---|
| Frontend | 3000 |
| Legacy | 3001 |
| Agents | 3002 |
| WS | 3003 |
| Channel | 3006 |
| Gateway | 3100 |
| DSH web Host（Rock/dsh） | 3080 |
| Rock loopback relay | 4090 |

## 7. 关联文档

- 总架构与「云 + 端」关系：`ARCHITECTURE.md`
- 微服务迁移与路由分流：`MICROSERVICES_MIGRATION.md`
- Rock 代码逻辑与排查路径：`docs/guide/ROCK_BOT_FEATURE_MAP.MD`
