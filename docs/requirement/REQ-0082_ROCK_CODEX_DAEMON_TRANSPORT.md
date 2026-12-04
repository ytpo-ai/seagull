# Requirement: REQ-0082 Rock codex daemon socket 传输

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0082 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_CODEX_DAEMON_TRANSPORT_PLAN](../plan/ROCK_CODEX_DAEMON_TRANSPORT_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-b3ed8859-c520-4bc8-b9dd-8f4864c2d97e |
| 状态 | done |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-12-04 |

## 2. 需求描述

### 2.1 背景

`@deepseek-ai/dsh-subagent-codex` 当前每个委派 spawn 一个 `codex app-server --stdio` 子进程，`thread/start` 固定 `ephemeral: true`，跑完 kill 进程。后果：codex 会话不落盘（`Thread.ephemeral` = "should not be materialized on disk"）、`source=appServer`（非交互）、`cwd=父工作区`（默认按 cwd 过滤），导致 codex TUI / Desktop 看不到、也无法续 rock 委派的会话。

codex 0.153.4 的常驻 **app-server daemon**（`codex app-server daemon` + `remote-control`）在控制 socket（`~/.codex/app-server-control/app-server-control.sock`）上服务同一套 app-server JSON-RPC 协议，会话落共享 daemon 存储、`codex agents`/TUI/Desktop 可见可续。

### 2.2 目标

1. `subagent-codex` 新增 `transport: 'stdio' | 'socket'` 配置（默认 `stdio`，非 breaking）。
2. `socket` 模式：`net.connect` 连接 daemon 控制 socket，复用现有 `CodexAppServerWire` 协议，`thread/start` 用 `ephemeral: false`。
3. 会话落盘到 daemon，codex 界面可见可续。
4. daemon 不在线默认 **fail loud**；可选 `ensureDaemon: true` 自动起 daemon。
5. `stdio` 默认行为（含 `env`/`disposeGraceMs` 语义）不变。

### 2.3 验收条件

- [x] `Config` 接受 `transport`（`'stdio'|'socket'`，默认 `stdio`）、`socketPath`（默认 daemon 控制 socket）、`ensureDaemon`（默认 `false`）。
- [x] `socket` 模式：连接 daemon 控制 socket，`thread/start` 传 `ephemeral: false`，会话落盘。
- [x] daemon 不在线 + `ensureDaemon: false` → `initialize` 失败 + 明确诊断（fail loud）。
- [x] `ensureDaemon: true` 时先 `spawn(['codex','app-server','daemon','start'])` 再连接。
- [x] 会话在 codex 界面可见（real-product 测试断言落盘产物 + `codex agents --remote` 可列出）。
- [x] run 结束后 daemon 仍存活（teardown 只关 socket，不杀 daemon）。
- [x] `stdio` 默认路径行为不变（现有单测/real-product 不回归）。
- [x] 单测 + keyless real-product + loader e2e 通过；`build:artifacts` + `build:check` 通过。

## 3. 技术方案摘要

- **配置**：`Config.transport?: 'stdio' | 'socket'`（默认 `stdio`）、`Config.socketPath?: string`（默认 `$CODEX_HOME ?? ~/.codex` + `/app-server-control/app-server-control.sock`）、`Config.ensureDaemon?: boolean`（默认 `false`）。`env`/`disposeGraceMs` 仅 stdio 路径生效，socket 路径忽略（文档标注）。
- **分流**：`CodexProvider.start()` 按 `transport` 分到 `startCodexRun`（stdio，现有）或 `startCodexDaemonRun`（socket，新）。
- **连接**：`net.connect({ path: socketPath })` → `new JsonRpcLineTransport(socket, socket)`（`net.Socket` 同是 Readable+Writable，复用现有 `CodexAppServerWire`）。连接失败（`ECONNREFUSED`/`ENOENT`）→ `CodexRunFailure({ stage:'initialize', category:'unknown' })`。
- **会话**：`CodexRunSpec.ephemeral` 参数化，`startThread(cwd, ephemeral, signal)` 传 `{ cwd, ephemeral, ... }`；socket 路径 `false`、stdio 路径 `true`；断言 `thread.ephemeral === ephemeral`。
- **teardown**：socket 路径 = `wire.close()` + `socket.destroy()`（daemon 继续活）；socket 的 `close`/`error` 事件作 terminal authority（对应现有 `child.done` 角色）。
- **复用**：`CodexAppServerWire`（initialize/startThread/runTurn/审批处理）、`settleRunResult`、`subprocessRunHandle` 不变。

### 影响范围

- **Rock（独立仓库 `workspace/rock`）**：`packages/subagent/subagent-codex/`（`src/index.ts`、`src/run.ts`、`src/wire.ts`、新增 `src/daemon.ts`、`tests/`）。
- **前端**：无。
- **数据库**：无（codex 会话落 codex 自己的 daemon 存储，不在 Seagull）。
- **API**：无新增对外端点。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0082_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- **决策**：`transport` 为新增可选（默认 `stdio`），非替换；daemon 不在线默认 fail loud，`ensureDaemon` 可选自动起；`env`/`disposeGraceMs` 保留、仅 stdio 生效。
- **风险**：daemon socket 帧格式 / 每连接 `initialize` 语义 / `ephemeral:false` 落盘行为需 real-product 实测；socket 路径是否尊重 `CODEX_HOME` 待实测；会话持久化带来磁盘/隐私累积。
- **依赖**：codex 0.153.4 常驻 daemon（`codex app-server daemon`）需已在员工机启动；`@deepseek-ai/dsh-subagent`/`dsh-subprocess`/`dsh-sdk-protocol` 现成能力。
