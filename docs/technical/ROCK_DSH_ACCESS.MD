# Rock 接入 DSH：两种传输（stdio 子进程 + web Remote API 常驻）

> 范围：`workspace/rock` 的 `@deepseek-ai/dsh-subagent-dsh-sdk`（REQ-0081，stdio）与 `@deepseek-ai/dsh-subagent-dsh-remote`（REQ-0090，web Remote API）。
> Remote API 的完整 wire 契约见 [ROCK_DSH_WEB_REMOTE_API.MD](./ROCK_DSH_WEB_REMOTE_API.MD)。

## 0. 结论

DSH 作为 rock 执行后端有**两种传输**，对应「子进程」与「非子进程（常驻 server）」两条路：

| | stdio（REQ-0081） | web Remote API（REQ-0090） |
|---|---|---|
| 包 | `subagent-dsh-sdk`（providerName `dsh`） | `subagent-dsh-remote`（providerName `dsh-remote`） |
| 形态 | spawn `dsh --profile sdk` 子进程，stdio JSON-RPC | 连已运行 `dsh web` Host，Typert HTTP unary |
| 会话可见性 | 独立 runtime，GUI 不可见 | 落共享 Host，dsh Web GUI 可见 |
| 需自实现传输 | 无（SDK 封装） | 是（cookie jar + unary envelope） |
| 结束会话 | `shutdown` + 子进程退出 | 无 dispose 端点，仅 `session/cancel` |

## 1. stdio 传输（REQ-0081）

- `startSdkRun`：`scrubbedParentEnv()` + `config.env` → spawn 隔离 `dshHome` 的子进程（`profile: sdk` + `patches`），`initialize` 握手后 `session.setWorkingDirectory` + `prompt` + `session/wait`。
- 回执：订阅子进程 `session.event`，`AssistantOutputFold` 折叠 `assistant/message` + `turn/end`；`sdkChildOutcome` 把 `turn/end` reason 映射为 stopReason（`completed`/`max-tokens`/`refusal`/`error`/`aborted`）。
- 生命周期：dispose = 本地 settle aborted + 有界 `shutdown` → stdin EOF → SIGTERM → SIGKILL。
- 支持 `agentOptions`（provider/model/reasoningEffort/maxTokens）。

## 2. web Remote API 传输（REQ-0090，非子进程）

- 鉴权：`GET /connect?token=<launchToken>&interactions=none` → `Set-Cookie` v2 cookie（`owner` principal 全放行）；token 只能从 `dsh web` 启动 stdout 的 URL 抓取。
- 端点（unary，`POST /api/<ns>/<method>`，body `{type:'client-request', rpcId, method, payload:{args}}`）：
  - `session/create`（`{ cwd }` → `{ sessionId }`）
  - `session/prompt`（`{ requestId, sessionId, mode:'queue', content:[{type:'text',text}] }` → `{ accepted:true }`）
  - `session/wait`（`{ sessionId, timeoutMs }` → `{ reason:'idle'|'input-required'|'timeout', output:{records} }`）
  - `session/cancel`（`{ sessionId }` → `{ accepted:true }`）
- 回执：轮询 `session/wait`，`reason !== 'timeout'` 即收尾；输出 = 最新非空 `assistant/message` 事件的 text。
- 生命周期：dispose 只 `session/cancel`；Host 与会话驻留（无 dispose 端点）。

## 3. 三不变量映射

| 不变量 | stdio 落点 | remote 落点 |
|---|---|---|
| 执行目录 | `session.setWorkingDirectory(spec.cwd)` | `session/create.cwd` |
| 上下文注入 | 子进程 preset/patches + 项目 `AGENTS.md` | Host preset（`session/create.agentPreset`） |
| LLM proxy | 子进程 `initialize` provider/model（首版 `deepseek-official`） | Host 部署级 provider `baseURL` → Seagull gateway |

## 4. 风险

- Remote API 为 pre-stable（无 wire 版本协商）；`session/follow`/`$events` 等流式面未接入（首版用 unary `session/wait`）。
- `input-required`（子会话请求交互审批）在 `interactions=none` 下阻塞，映射为 `error`。
- 模型级 stop reason（max-tokens vs completed）需从 `turn/end` 事件补验，当前从会话级 `idle` 条件推断。
