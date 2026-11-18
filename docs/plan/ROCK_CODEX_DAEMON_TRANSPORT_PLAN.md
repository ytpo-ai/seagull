# Plan: ROCK_CODEX_DAEMON_TRANSPORT_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 需求管理 ID | |
| 所属项目 | workspace/rock（deepseek-harness fork，`packages/subagent/subagent-codex`） |
| OpenCode Session | |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-19 |

## 2. 背景

Rock 的 codex 执行后端 = `@deepseek-ai/dsh-subagent-codex`。当前每个委派都 spawn 一个 `codex app-server --stdio` 子进程，`thread/start` 固定 `ephemeral: true`，跑完 kill 进程。

由此带来两个后果：

1. **codex 界面看不到会话**：`ephemeral:true` 使线程不落盘（codex 协议 `Thread.ephemeral` = "should not be materialized on disk"），且会话 `source = appServer`（非交互）+ `cwd = 父工作区`（默认按 cwd 过滤）。用户在 codex TUI / Desktop 里看不到、也没法续 rock 委派的会话。
2. **进程一次性**：每次委派新建/销毁一个 codex 进程，无共享、无复用。

codex 0.153.4 提供常驻 **app-server daemon**（`codex app-server daemon` + `remote-control`），在控制 socket（`~/.codex/app-server-control/app-server-control.sock`）上服务**同一套 app-server JSON-RPC 协议**，且会话落在共享 daemon 存储、`codex agents`/TUI/Desktop 直接可见。

因此本计划为 `subagent-codex` 增加一个 **`socket` 传输**：连接常驻 daemon 的 unix socket 驱动 codex，`thread/start` 用 `ephemeral: false` 让会话落盘可见。**保留 `stdio` 为默认**（自包含、向后兼容），`socket` 为可选项。

## 3. 目标

1. `subagent-codex` 新增 `transport: 'stdio' | 'socket'` 配置（默认 `stdio`，非 breaking）。
2. `socket` 模式：`net.connect` 连接 daemon 控制 socket，复用现有 `CodexAppServerWire` 的 initialize/startThread/runTurn 协议，`thread/start` 用 `ephemeral: false`。
3. 会话落盘到 daemon，`codex agents`/TUI/Desktop 可见可续。
4. daemon 不在线时默认 **fail loud**（`initialize` 失败 + 明确诊断）；可选 `ensureDaemon: true` 自动起 daemon。
5. `stdio` 默认行为不变（含 `env`/`disposeGraceMs` 语义）。

## 4. 执行步骤

1. [ ] `src/index.ts`：`Config` 增加 `transport?`（`'stdio'|'socket'`，默认 `stdio`）、`socketPath?`（默认 daemon 控制 socket）、`ensureDaemon?`（默认 `false`）；`CodexProvider.start()` 按 transport 分流到 `startCodexRun`（stdio）或新 `startCodexDaemonRun`（socket）。
2. [ ] 新增 `src/daemon.ts`：`connectDaemonSocket(path)`（`net.connect({ path })`，连接失败→`CodexRunFailure({ stage:'initialize', category:'unknown' })`）+ `startCodexDaemonRun`（复用 initialize/startThread/runTurn；teardown = `wire.close()` + `socket.destroy()`，不杀 daemon）。`ensureDaemon:true` 时先 `spawn(['codex','app-server','daemon','start'])` 再连。
3. [ ] `src/wire.ts`：`startThread(cwd, ephemeral, signal)` 参数化，`CodexRunSpec` 增加 `ephemeral`；socket 路径传 `false`，stdio 路径保持 `true`；断言 `thread.ephemeral === ephemeral`。
4. [ ] `src/run.ts`：把「进程 teardown」与「socket teardown」抽成同形接口，各自注入；socket 路径用 socket 的 `close`/`error` 事件作 terminal authority（对应现有 `child.done` 角色）。
5. [ ] 测试：keyless real-product 扩展（隔离 `CODEX_HOME` + loopback model 起 daemon，走 socket 连接，断言会话落盘 + `codex agents --remote unix://<sock>` 可见 + run 后 daemon 存活）；包单测（连接失败映射、ephemeral 取值、socket teardown、transport 配置校验）；loader e2e（Config 接受新字段）。
6. [ ] 文档更新（见 §6）+ `git commit`。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0082 | Rock codex daemon socket 传输（subagent-codex 新增 `transport:'socket'`，会话落盘可见） | [链接](../requirement/REQ-0082_ROCK_CODEX_DAEMON_TRANSPORT.md) | draft |

## 6. 关键影响点

- **后端（rock）**：`workspace/rock/packages/subagent/subagent-codex/`（`src/index.ts`、`src/run.ts`、`src/wire.ts`、新增 `src/daemon.ts`、`tests/`）。
- **前端**：无。
- **测试**：keyless real-product + 包单测 + loader e2e。
- **文档**：`packages/subagent/subagent-codex/README.md/.zh`、`docs/config-catalog.md/.zh`（自动生成）、upgrade guide、`.agents/notes` supersession 检查（归档 note §86/88 "product sessions … not prebuilt" 被部分取代）、`docs/dailylog/`。

## 7. 风险与依赖

- **daemon socket 帧格式是否与 stdio 完全一致**、**每个 socket 连接是否需独立 `initialize`**：real-product 测试先验证，是方案成立前提。
- `socketPath` 默认值是否尊重 `CODEX_HOME`（实现时实测确认；本机为 `~/.codex/app-server-control/app-server-control.sock`）。
- `ephemeral:false` 下 app-server 是否真的 materialize 到 daemon 存储并被 `agents` 列出（real-product 验证）。
- 会话持久化的磁盘/隐私累积（每次委派在 `~/.codex` 留一条会话）。
- 并发委派：每次 run 一个独立 socket 连接，避免共享连接竞争。
- 修改的是 DSH stock 包（fork 内改动），为**新增可选配置**、不改默认行为，后续可考虑回上游。

## 8. 备注

- 关联技术协议：[EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD)、[ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD](../technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD)。
- codex 执行面：`codex app-server --stdio`（进程）vs `codex app-server daemon` + `remote-control`（常驻 + socket）；两者协议相同，差异在传输与生命周期。
