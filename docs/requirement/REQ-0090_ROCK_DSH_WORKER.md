# Requirement: REQ-0090 Rock 复用 dsh web Remote API 作为 DSH 常驻执行后端

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0090 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_DSH_WORKER_PLAN](../plan/ROCK_DSH_WORKER_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | done |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |

## 2. 需求描述

### 2.1 背景

Rock（ConnectorClient）把 DSH 作为**外部执行后端**委派时，当前走 `@deepseek-ai/dsh-subagent-dsh-sdk`（REQ-0081）：spawn 独立 DSH 子进程、stdio JSON-RPC 驱动——**是子进程方式**。

DSH 的自动化协议（`sdk/server`、`dsh-acp`）都是 stdio；唯一非子进程的 server 面是 **`dsh web`**（`api/gateway` + `remotes` + `host/webserver`，HTTP + WebSocket 的 Client↔Host Remote API）。选型结论：**路线 A = 复用 `dsh web` 的 Remote API**，会话落在共享 Host 上、DSH Web GUI 可见（类比 codex daemon → codex UI / opencode server → web UI）。

### 2.2 目标

1. rock 连一台已运行的 `dsh web` Host，走 HTTP/WS Remote API 委派 DSH，**非子进程**（不 spawn DSH 子进程）。
2. 建会话（执行目录 = 父工作区）→ 派发 prompt → 收历史/事件 → 取消/结束会话。
3. 会话落在共享 Host 上，DSH Web GUI 可见。
4. 三不变量：执行目录（session/agent cwd）、上下文注入（preset/agent 指令 + `AGENTS.md`）、LLM proxy（provider `baseURL` → Seagull gateway）。
5. 生命周期：dispose 只结束会话，不关 `dsh web` Host 本身；Host 不可达 fail-loud。

### 2.3 验收条件

- [ ] 摸清 `dsh web` Remote API 的**鉴权模型 + 会话/prompt 端点的外部可调用契约**（`remotes`/`session-controller`/Connection 的 HTTP/WS 端点、请求/响应 shape、鉴权）。
- [ ] rock 侧新增 DSH 常驻 adapter（连 Host → 建会话 → 派发 → 收结果 → 取消）。
- [ ] 会话落共享 Host、DSH Web GUI 可见（本机真实组合测试）。
- [ ] `dsh web` Host 不可达 fail-loud（安全诊断）。
- [ ] 单测 + 本机真实组合测试通过；`build:artifacts` + `build:check` 通过。

## 3. 技术方案摘要

- **路线**：复用 `dsh web` 的 Remote API（`api/gateway` 承载 typed unary calls / multiplexed streams / forwarded events，`remotes` 决定暴露哪些 capability，`session-controller` 建会话/发 prompt/收历史）。
- **adapter 形态**：rock 侧 DSH 常驻 adapter（连 Host 的 HTTP/WS），复用 `subagent` seam + `tool-subagent` + job/回执基础设施（对齐 `subagent-codex`/opencode worker 形态）。
- **鉴权**：本机 `dsh web` session/鉴权模型（首版本机）；跨机鉴权后续评估。
- **三不变量**：执行目录 → session cwd；上下文注入 → preset/agent 指令 + 项目 `AGENTS.md`；LLM proxy → provider `baseURL` → Seagull gateway。
- **生命周期**：dispose 只结束/取消会话，不关 Host；Host 不可达 → fail-loud。

### 影响范围

- **Rock（`workspace/rock`）**：新增 DSH 常驻 adapter package；注册进 `rock-app` bundle（per-tool `preset-rock-dsh-remote` + `tool-subagent` provider `dsh-remote`，或复用现有 `dsh` toolType 的远程分支）。
- **前端**：无（首版）。
- **数据库**：无（会话落 `dsh web` Host 的 session 存储）。
- **API**：无新增对外端点（消费现有 Remote API）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0090_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- **风险**：`api/gateway`/`remotes` 是 GUI 契约（pre-stable），作为外部派发面需确认可调用性与版本承诺；鉴权模型需实测（本机 session vs 跨机）。
- **与 REQ-0081 关系**：同一执行后端（DSH）的两种传输——REQ-0081 = stdio 子进程，本需求 = 常驻 `dsh web` Remote API。
- **长期**：路线 B（`dsh-acp` 补 HTTP/SSE transport）作为标准自动化 daemon 的长期面，本期不做。
- **依赖**：`dsh web` Host 常驻运行；`@deepseek-ai/dsh-subagent`（`SubagentProvider` seam）。
