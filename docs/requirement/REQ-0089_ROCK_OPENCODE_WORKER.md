# Requirement: REQ-0089 Rock 接入 opencode v2 作为 agent 工具

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0089 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_OPENCODE_WORKER_PLAN](../plan/ROCK_OPENCODE_WORKER_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | done |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |

## 2. 需求描述

### 2.1 背景

Rock 的 agent 执行后端 = bot 绑定的 `toolType`。`codex`（REQ-0082，daemon socket）与 `dsh`（REQ-0081，stdio 子进程）已接入运行时委派，但 **opencode 未接入**（未知 toolType 回退 codex）。

opencode v2 是桌面应用 + 本地常驻 server（本机实测 49374），`/api` 用 HTTP Basic 认证（用户名 `opencode`、密码 = server password）。本机官方发现路径 = 读注册文件 `~/.local/state/opencode/service.json` 拿 `{ url, password, ... }`，拼 `Basic base64("opencode:"+password)`。已实测：无鉴权 401，带 Basic `/openapi.json` 200（138 端点完整 spec）。

### 2.2 目标

1. 新增 opencode **`SubagentProvider`**（对齐 `subagent-codex`，挂 `ctx.subagents`），providerName 默认 `opencode`。
2. 非子进程接入：discover `service.json` → Basic → REST（建会话/派发/收结果/取消），**不 spawn opencode 子进程**。
3. 三不变量：执行目录（`session.location`）、上下文注入（`session.agent`/项目 `AGENTS.md`/instructions）、LLM proxy（opencode provider `baseURL` → Seagull gateway）。
4. 生命周期：dispose 只结束/中断 opencode 会话，不关 opencode server 本身；`service.json` 缺失或 401 fail-loud。

### 2.3 验收条件

- [ ] 新增 opencode `SubagentProvider`（providerName 默认 `opencode`），`capabilities = NO_START_CAPABILITIES`、`inheritsParentContext = false`。
- [ ] discover：读 `service.json`（`servicePath` 可配，默认 `~/.local/state/opencode/service.json`），构造 Basic 头；文件缺失/密码缺失 fail-loud（安全诊断）。
- [ ] 派发：`POST /api/session`（`location` = 父工作区）→ `POST /api/session/{id}/prompt`（`text` = 任务文本）→ 返回 subagent result。
- [ ] 收结果：`GET /api/event`（SSE）或轮询 `GET /api/session/{id}/message`，映射为 `output` + `stopReason`。
- [ ] 取消：`POST /api/session/{id}/interrupt`；dispose 不关 opencode server。
- [ ] 单测 + 本机真实 opencode v2 组合测试通过；`build:artifacts` + `build:check` 通过。

## 3. 技术方案摘要

- **adapter 形态**：DSH `SubagentProvider`（复用 `subagent` seam + `tool-subagent` + job/回执基础设施），providerName 可配、默认 `opencode`。
- **discover + auth**：读 `service.json` → `Authorization: Basic base64("opencode:"+password)`；跨机/不可信场景走 pair（`POST /api/pair` → `GET /auth/connect/{code}` 拿 30 天 session token），首版仅本机。
- **派发**：`POST /api/session`（`location`=父 cwd、可选 `title`/`agent`/`model`/`permissions`）→ 取 `id` → `POST /api/session/{id}/prompt`（`text` 必填）。
- **回执**：SSE `GET /api/event` 流式（优先），降级轮询 `GET /api/session/{id}/message`；映射 opencode 事件到 subagent `SubagentResult`（`output` + `stopReason`，复用 `settleRunResult`）。
- **生命周期**：dispose → `POST /api/session/{id}/interrupt`（best-effort），只结会话、不杀 server；`service.json` 缺失/401 → `initialize` fail-loud。

### 影响范围

- **Rock（`workspace/rock`）**：新增 opencode worker package（discover + auth + REST 派发/回执/取消），注册进 `rock-app` bundle（per-tool `preset-rock-opencode` + `tool-subagent` provider `opencode`）。
- **前端**：无（首版）。
- **数据库**：无（opencode 会话落 opencode 自己的 server 存储）。
- **API**：无新增对外端点。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0089_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- **凭据安全**：password 从 `service.json` 读，不落明文到 parent session/log；改密码令旧 session 失效，rock 需处理 401（重新 discover 或 fail-loud）。
- **版本**：本机 opencode 2.2.5；端点/字段来自 `/openapi.json`，升级需回归（spec 可运行时拉取校验）。
- **本机 vs 跨机**：首版本机（复用根密码）；跨机走 pair 拿 30 天 session token，不共享根密码。
- **依赖**：`@deepseek-ai/dsh-subagent`（`SubagentProvider` seam）、opencode v2 常驻 server。
