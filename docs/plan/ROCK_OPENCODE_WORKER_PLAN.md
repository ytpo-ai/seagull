# Plan: ROCK_OPENCODE_WORKER_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 需求管理 ID | |
| 所属项目 | workspace/rock（rock 侧 adapter）+ opencode v2（外部产品） |
| OpenCode Session | |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-19 |

## 2. 背景

Rock 的 agent 执行后端 = bot 绑定的 `toolType`（`codex / pi / opencode / dsh / acp / claude-code`）。当前运行时委派只接入了 `codex`（已走 daemon socket，见 REQ-0082）和 `dsh`（stdio 子进程，见 REQ-0081）；**opencode 尚未接入**（REQ-0081 里「未知 toolType 回退 codex」）。

opencode v2 是**桌面应用 + 本地常驻 server**（默认端口动态，本机实测 49374），本身就是 client/server 架构：

- `/api` 用 **HTTP Basic 认证**（`WWW-Authenticate: Basic realm="Secure Area"`），用户名固定 `opencode`，密码是 server password。
- 本机客户端（opencode 自家 CLI/Desktop）的官方发现路径 = 读注册文件 `~/.local/state/opencode/service.json`，拿到 `{ id, version, url, pid, password }`，然后拼 `Basic base64("opencode:"+password)`。
- server password 持久化于 `~/.config/opencode/service.json`（0600），重启不变；改密码会让所有 session 立即失效。
- `/openapi.json`（带 Basic）返回 138 个端点的完整 OpenAPI spec。

**已实测验证**（本机）：读 `service.json` 拿 url+password → Basic 访问 `/openapi.json` 200、350KB spec；无鉴权 401。

因此 opencode 的「非子进程」接入 = **连常驻 server 走 REST，不 spawn 子进程**，这是它天然支持的形态。

## 3. 目标

1. rock 接入 opencode v2 作为执行后端（`toolType: opencode`），**非子进程**：discover 常驻 server → Basic → REST。
2. 复用官方客户端路径：读 `service.json` 拿 `url` + `password`，统一带 `Authorization: Basic base64("opencode:"+password)`。
3. 满足三不变量：**执行目录**（`session.location`）、**上下文注入**（`session.agent`/`permissions` + 项目级 `AGENTS.md`/instructions）、**LLM proxy**（opencode provider `baseURL` → Seagull gateway）。
4. 派发链路：`POST /api/session`（建会话）→ `POST /api/session/{id}/prompt`（派发 text）→ `GET /api/event`（SSE）或轮询 `GET /api/session/{id}/message`（收结果）→ `POST /api/session/{id}/interrupt`（取消）。

## 4. 执行步骤

1. [x] **定 adapter 形态**：已定 DSH `SubagentProvider`（对齐 `subagent-codex`，复用 `subagent` seam + `tool-subagent` + job/回执基础设施），挂 `ctx.subagents`，providerName 默认 `opencode`。
2. [ ] 实现 **discover + auth**：读 `~/.local/state/opencode/service.json`（可配 `servicePath`），构造 Basic 头；文件缺失/密码缺失 fail-loud。
3. [ ] 实现 **REST 派发**：建会话（`location` = 父工作区，`title`/`agent` 可配）+ 派发 prompt（`text`）。
4. [ ] 实现 **结果回执**：优先 SSE `GET /api/event`（流式），降级轮询 `GET /api/session/{id}/message`；把 opencode 事件映射为 subagent 结果（output + stopReason）。
5. [ ] 实现 **取消**：`POST /api/session/{id}/interrupt`；dispose 时只结束会话、不动 opencode server 本身。
6. [ ] **LLM proxy**：opencode provider `baseURL` 指向 Seagull gateway（`/api/provider` + opencode 配置），key 走 connector 凭据。
7. [ ] 测试：本机真实 opencode v2 组合测试（discover+建会话+prompt+收结果）+ 单测（Basic 头、session 映射、取消、fail-loud）；`build:artifacts` + `build:check`。
8. [ ] 文档 + `git commit`（见 §6）。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0089 | Rock 接入 opencode v2 作为 agent 工具（SubagentProvider，非子进程 REST） | [链接](../requirement/REQ-0089_ROCK_OPENCODE_WORKER.md) | draft |

## 6. 关键影响点

- **Rock（`workspace/rock`）**：新增 opencode worker adapter package（discover + auth + REST 派发/回执/取消）。
- **前端**：无（首版）。
- **测试**：本机真实组合测试 + 单测。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表、`docs/technical/` 接入协议、`docs/dailylog/`。

## 7. 风险与依赖

- **opencode 版本**：本机 2.2.5；`/api/session`、`/prompt`、`/event` 的字段来自 `/openapi.json`，升级需回归（spec 可运行时拉取校验）。
- **凭据生命周期**：server password 持久但可被显式改（改密码令旧 session 失效）；rock 需处理 401 → 重新 discover 或 fail-loud。
- **事件回执选型**：SSE 流式 vs 轮询 message，需实测 opencode `/api/event` 的事件语义再定。
- **本机 vs 跨机**：首版只做**本机**（读 service.json + Basic 复用根密码）；跨机再走 pair 拿 30 天 session token（不共享根密码）。
- **三不变量**：`location`/`agent`/LLM proxy 的 opencode 侧语义需实测确认（字段来自 spec，未逐项验证运行行为）。

## 8. 备注

- 关联技术协议：[ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD](../technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD)、[AGENT_CONNECTOR_PROTOCOL.MD](../technical/AGENT_CONNECTOR_PROTOCOL.MD)。
- 与已完成的 codex daemon（REQ-0082）同属「rock 外部 agent 非子进程接入」系列；opencode 是其中 REST/Basic 形态的代表。
- 凭据安全：password 从 `service.json` 读，不落明文到 parent session/log。
