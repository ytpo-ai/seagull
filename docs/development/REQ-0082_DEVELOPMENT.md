# Development: REQ-0082_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0082_DEVELOPMENT |
| 关联 Requirement | [REQ-0082 Rock codex daemon socket 传输](../requirement/REQ-0082_ROCK_CODEX_DAEMON_TRANSPORT.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_CODEX_DAEMON_TRANSPORT_PLAN](../plan/ROCK_CODEX_DAEMON_TRANSPORT_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-b3ed8859-c520-4bc8-b9dd-8f4864c2d97e |
| 开发日期 | 2026-12-04 |
| 状态 | 已完成 |

## 2. 实现摘要

收尾 codex 作为 Rock 常驻执行后端的接入，使其与 dsh-remote / opencode 对齐并跑通任务分派流程。分三部分：

1. **daemon socket 传输（REQ-0082 本体，早前已落盘）**：`subagent-codex` 新增 `transport: 'stdio' | 'socket'`、`socketPath`、`ensureDaemon` 配置，`socket` 路径 `net.connect` 连接本机 `codex app-server daemon` 控制 socket，`thread/start` 用 `ephemeral: false` 让会话落盘可见（commit `a9b57103e9`）。
2. **派发时按 bot 选模型（补齐能力差距）**：`subagent-codex` 读取父 agent 的 `agentOptions.model`（bot 绑定模型），优先于静态 `config.model` 传给 `thread/start.model`，镜像 `subagent-dsh-remote`（`resolveRelayRoute`）/ `subagent-opencode`（`resolveRelayAgent`）。
3. **修复阻塞 codex 分派的 LLM 通路 bug**：`cloud-llm-adapter` 在 `resolveModel` 声明 `defaultMaxTokens`，使 anthropic-messages 请求始终携带必需的 `max_tokens`（此前省略导致网关拒绝 `kimi-k3`，错误被 SSE 解析静默吞掉，表现为「stream ended before completion」+ 空响应，父 thin-relay 不派发子代理）。

## 3. 代码改动点

### 后端（rock 独立仓库 `workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/subagent/subagent-codex/src/index.ts` | 新增 `resolveCodexModel`；`start()` 读 `parentAgentOptionsForDelegation(request.parent).model` 优先于 `config.model`，socket/stdio 两条路径共用 |
| `packages/subagent/subagent-codex/tests/subagent-codex.spec.ts` | 新增 `resolveCodexModel` 纯函数单测 |
| `packages/rock/cloud-llm-adapter/src/adapter.ts` | `resolveModel` 增加 `defaultMaxTokens: 8192`（常量 `DEFAULT_MAX_TOKENS`） |
| `packages/rock/cloud-llm-adapter/tests/cloud-llm-adapter.spec.ts` | 新增 `resolveModel` 返回 `defaultMaxTokens` 的断言 |

### 前端

无。

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 单元测试通过：`cloud-llm-adapter`（26 tests）+ `subagent-codex`（63 tests，含 `daemon.spec.ts`）全绿
- [x] TypeCheck 通过：`pnpm run typecheck` 5/5 gate 通过
- [ ] 端到端跑通：需重启 3087 Rock 实例后验证「架构师 bot 调试 → 父 thin-relay 派发 → codex daemon socket → relay → Seagull」

验证说明：

- 直接 `curl` 网关 `/v1/bots/{架构师}/messages`（anthropic-messages，带 `max_tokens`）实测返回完整 `message_delta` + `tool_use`，确认 max_tokens 缺失是「stream ended before completion」根因。
- codex daemon socket 存活（`~/.codex/app-server-control/app-server-control.sock` → `/private/tmp/codex-daemon-501/...`，`codex` PID 31609 持有），`rock-llm-relay`（4090）在听。

## 5. 踩坑记录

- **anthropic-messages 必需 `max_tokens`**：`cloud-llm-adapter.buildAnthropicBody` 在 `options.maxTokens === undefined` 时省略 `max_tokens`，网关/上游对 `kimi-k3` 返回 in-band `error` SSE 事件（`max_tokens: must be >= 1`），而 `handleAnthropicSseLine` 的 `default` 分支静默吞掉该事件 → 无 `finish` chunk → 日志记为「stream ended before completion」、父 agent 空响应、不派发子代理。修复：`resolveModel` 声明 `defaultMaxTokens`，由 harness 在 stream 前物化。
- **codex daemon socket 是 WebSocket 不是 JSONL（2026-12-05 修正）**：早期实现误以为 daemon 控制 socket 与 stdio 一样用换行 JSONL framing（`net.connect` + `JsonRpcLineTransport`）。实测 codex 0.173+ 的 `--listen unix://` 走 HTTP Upgrade → WebSocket，raw JSONL 连接会被 daemon 关闭（「app-server protocol stream closed」）。修复：`connectDaemonWebSocket` 用 `ws+unix://`（`ws` 库）做握手，`WebSocketDuplex` 把「每帧一条 JSON-RPC」适配成换行字节流复用 `JsonRpcLineTransport`。E2E 实测（real daemon socket）返回 `PONG`。commit `9b0d8876c6`。
- **codex 模型全局性**：codex 的 `model`/`model_provider` 是 `config.toml` 全局配置（一个 `CODEX_HOME` 一个 bot）。`thread/start.model` 可覆盖线程级模型，但 provider 仍是全局；多 bot 需 per-bot `CODEX_HOME`（deferred，见 `rock-config-codex.md` 备注）。
- **MCP 工具命名不一致（待跟进）**：打卡任务 prompt 用 `builtin_work_checkin_create`（下划线），而 Seagull MCP server 暴露 `builtin.work.checkin.create`（点分四段，REQ-0176）。codex 侧按 prompt 找 `builtin_work_checkin_create` 找不到 → turn `badRequest`/`product-error`。命名生成点在 Seagull 任务派发链路，需进一步定位并统一为点分命名。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-12-04 | anthropic-messages 省略 `max_tokens` 导致「stream ended before completion」 | 本记录 §5（未单独立 fix 文档，随 REQ-0082 收尾） |
