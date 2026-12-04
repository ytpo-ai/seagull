# Rock 接入 Codex：daemon socket 传输（非子进程）

> 范围：`workspace/rock` 的 `@deepseek-ai/dsh-subagent-codex`（`packages/subagent/subagent-codex/`），REQ-0082。
> 本文只描述「非子进程（daemon socket）」接入契约；stdio 路径（每委派 spawn `codex app-server --stdio`）仍是默认但非本文重点。

## 0. 结论

Codex 的「非子进程」接入 = 连接本机常驻 **app-server daemon** 的控制 socket，在同一套 app-server JSON-RPC 协议上驱动会话。会话落共享 daemon 存储、`codex agents`/TUI/Desktop 可见可续；run 结束后 daemon 仍存活（teardown 只关 socket）。

## 1. 传输

| 项 | 值 |
|---|---|
| 传输 | Unix domain socket（控制 socket），**WebSocket 帧**（HTTP Upgrade） |
| 默认路径 | `$CODEX_HOME` 或 `~/.codex` + `/app-server-control/app-server-control.sock` |
| 协议 | app-server JSON-RPC（`CodexAppServerWire` 承担产品方法）；`ws+unix://`（`ws` 库）承担 WebSocket 握手与帧，`WebSocketDuplex` 把「每帧一条 JSON-RPC」适配成 `JsonRpcLineTransport` 所需的换行分隔字节流 |
| 连接 | `new WebSocket('ws+unix://' + path)`；连接失败（ECONNREFUSED/ENOENT）→ `initialize` fail loud |

> ⚠️ 早期实现误以为 daemon socket 与 stdio 一样用 JSONL 换行 framing（`net.connect` + `JsonRpcLineTransport`）；实测 codex 0.173+ 的 `--listen unix://` 走 WebSocket，raw JSONL 会被 daemon 关闭。2026-12-05 起改为 WebSocket 传输。

## 2. 协议（`CodexAppServerWire`）

一次 daemon-socket run 复用与 stdio 相同的 wire：

1. `initialize`/`initialized` 握手（`clientInfo` + capabilities）。
2. `thread/start`，传 `{ cwd, ephemeral: false, ...permissionParams }`（**非 ephemeral**，会话落盘）。
3. `turn/start`（`input: [{type:'text',text,...}]`）→ 等 `turn/completed` 通知。
4. 审批请求（`item/commandExecution|fileChange|permissions/requestApproval` 等）按 `permissionMode` 自动响应（decline/cancel/deny）。
5. `turn/interrupt` 取消（best-effort）。

## 3. 配置（`Config`）

| 字段 | 默认 | 含义 |
|---|---|---|
| `providerName` | `codex` | `ctx.subagents` 注册名 |
| `transport` | `stdio` | `socket` 时走 daemon socket |
| `socketPath` | daemon 控制 socket | 显式覆盖 |
| `ensureDaemon` | `false` | 先 `codex app-server daemon start` 再连接 |
| `permissionMode` | `never` | `never`/`approve-for-me`/`dangerously-bypass-approvals-and-sandbox` |
| `model` | — | 可选固定模型；派发时父 agent 的 `agentOptions.model`（bot 绑定模型）优先，静态 `model` 兜底 |

rock-app 使用：`transport: socket`、`permissionMode: approve-for-me`。

## 4. 生命周期

- `start()`：`assertUsableCwd` →（可选 `ensureDaemon`）→ `connectDaemonSocket` → `wire.start/initialize/startThread(cwd, ephemeral:false)` → 发布 run。
- 回执：`runTurn(texts, signal)` 等 `turn/completed` → `SubagentResult`（`completed`/`max-tokens`/`refusal`/`error`）。
- `dispose()`：`wire.close()` + `socket.destroy()`，**daemon 不杀**；`requestCancel` 先 `turn/interrupt`。

## 5. 三不变量映射

| 不变量 | Codex 侧落点 |
|---|---|
| 执行目录 | `thread/start.cwd`（= 父工作区） |
| 上下文注入 | `turn/start.input`（text-only 任务）；Codex 自身 `AGENTS.md`/instructions 由其配置承载 |
| LLM proxy | 部署级：Codex `base_url` 指向 `rock-llm-relay`（`http://127.0.0.1:4090/v1/bots/{agentBotId}`，REQ-0082 前身 D-034 通路） |

## 6. 风险

- ~~daemon socket 帧格式 / 每连接 `initialize` 语义~~：已实测确认 codex 0.173+ 的 `unix://` 走 WebSocket（HTTP Upgrade），raw JSONL 被拒；已改为 `ws+unix://`。
- socket 路径是否尊重 `CODEX_HOME` 待实测；会话持久化带来磁盘/隐私累积。
