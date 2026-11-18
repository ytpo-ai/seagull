# Plan: ROCK_DSH_WORKER_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 需求管理 ID | |
| 所属项目 | workspace/rock（rock 侧 adapter + DSH 自身 runtime） |
| OpenCode Session | |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-19 |

## 2. 背景

Rock（ConnectorClient）本身就是 DSH（DeepSeek Harness）的 fork。它把 DSH 作为**外部执行后端**委派时，当前走 `@deepseek-ai/dsh-subagent-dsh-sdk`（REQ-0081）：spawn 独立 DSH 子进程、stdio JSON-RPC 驱动——**是子进程方式**。

DSH 自身的「非子进程」交互面现状：

| 面 | 形态 | 是否自动化 daemon |
|---|---|---|
| `dsh-subagent-dsh-sdk` / `sdk/server` | stdio JSON-RPC | ❌ 子进程 |
| `dsh-acp`（`packages/acp/acp`） | JSON-RPC **stdio**，明确拒绝 SSE/HTTP ACP 传输 | ❌ 子进程 |
| `dsh web`（`api/gateway` + `remotes` + `host/webserver`） | **HTTP + WebSocket**（Client↔Host Remote API，GUI 后端） | ⚠️ 是 server，但面向 GUI |

所以 DSH 目前**没有 codex/opencode 那种「面向外部派发的常驻自动化 daemon」**：它的自动化协议（ACP/SDK）是 stdio，唯一非子进程的 web host 是给 GUI 用的 Remote API。

本计划目标：让 DSH 也能以**非子进程（常驻 server）**方式被 rock 委派，并满足三不变量（执行目录 / 上下文注入 / LLM proxy）。有两条路线，需先决策。

## 3. 目标与两条路线

> **已定：路线 A**（复用 `dsh web` 的 HTTP/WS Remote API）。路线 B（ACP over HTTP/SSE）保留为长期标准面，本期不实现。

### 路线 A：复用 `dsh web` 的 HTTP/WS Remote API（改造成自动化入口）

- rock 连一台已运行的 `dsh web` Host，走 `api/gateway` + `remotes` 的 HTTP/WS，用 `session-controller` 建会话/发 prompt/收历史。
- 会话落在共享 Host 上，**DSH Web GUI 可见**（类比 codex daemon → codex UI）。
- 优点：复用现成 Host，改动小；缺点：Remote API 是 GUI 契约，不是标准自动化面，需评估其稳定性和鉴权（本机 session）是否适合外部派发。

### 路线 B：给 DSH 补 ACP over HTTP/SSE server（标准自动化 daemon）

- 在 `dsh-acp`（当前 stdio-only）上补 HTTP/SSE ACP 传输，让 DSH 以标准 ACP 协议对外提供常驻服务。
- 优点：标准协议、可跨机、与 ACP 生态对齐；缺点：是 DSH 内的新工作（当前 ACP 明确「Unsupported: SSE or ACP-transport MCP」），工作量和兼容面更大。

## 4. 执行步骤

1. [x] **决策 A/B**：已定路线 A（复用 `dsh web` 的 HTTP/WS Remote API）；B（ACP over HTTP/SSE）作为长期标准面，本期不做。
2. [ ] 摸清 `dsh web` Remote API 的鉴权 + 会话/prompt 端点的外部可调用契约（或 ACP-over-HTTP 的改动范围）。
3. [ ] 实现 rock 侧 adapter：连 Host/ACP server → 建会话（执行目录）→ 派发 → 收事件/结果 → 取消。
4. [ ] 三不变量映射：执行目录（session/agent cwd）、上下文注入（preset/agent 指令 + `AGENTS.md`）、LLM proxy（provider baseURL → Seagull gateway）。
5. [ ] 测试：本机真实组合测试 + 单测；`build:artifacts` + `build:check`。
6. [ ] 文档 + `git commit`。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0090 | Rock 复用 dsh web Remote API 作为 DSH 常驻执行后端（非子进程） | [链接](../requirement/REQ-0090_ROCK_DSH_WORKER.md) | draft |

## 6. 关键影响点

- **Rock（`workspace/rock`）**：新增 DSH worker adapter；路线 B 还需改 `packages/acp/acp`（补 HTTP/SSE ACP transport）。
- **前端**：无。
- **测试**：真实组合测试 + 单测（含 ACP transport 兼容面）。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表、`docs/technical/`、`docs/dailylog/`。

## 7. 风险与依赖

- **Remote API 稳定性**：`api/gateway`/`remotes` 是 GUI 契约（pre-stable），作为外部派发面需确认可调用性与版本承诺。
- **ACP-over-HTTP 是新能力**：需改 DSH 核心 ACP transport，影响面/测试面较大，需单独评估。
- **鉴权**：本机 `dsh web` 的 session/鉴权模型 vs 跨机，决定是否要做类似 codex remote-control / opencode pair 的配对。
- **三不变量**：DSH 侧 cwd/context/LLM proxy 的注入点在 web/ACP 两种路线下不同，需实测。

## 8. 备注

- 关联技术协议：[ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD](../technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD)、[AGENT_CONNECTOR_PROTOCOL.MD](../technical/AGENT_CONNECTOR_PROTOCOL.MD)、`packages/acp/acp/README.md`、`packages/api/README.md`。
- 与 REQ-0081（`subagent-dsh-sdk` stdio 接入）是**同一执行后端的两种传输**：REQ-0081 = 子进程，本计划 = 常驻 server。
- 与 codex daemon（REQ-0082）、opencode worker（ROCK_OPENCODE_WORKER_PLAN）同属「rock 外部 agent 非子进程接入」系列。
