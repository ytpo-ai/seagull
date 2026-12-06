# Requirement: REQ-0148_PARENT_SESSION_INJECT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0148 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock 中继 / 外部执行器） |
| 所属 Plan | [ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN](../plan/ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-c8399b9a-30e2-4786-b71a-27d8cc58b469 |
| 状态 | done |
| 创建日期 | 2026-11-26 |
| 最后更新 | 2026-11-26 |

## 2. 需求描述

### 2.1 背景

REQ-0147 打通了「会话 id 透传 + 归并」主干，但外部执行器（Codex / nested DSH）经 `rock-llm-relay` 发起 LLM 调用时，并不知道父 Rock 任务会话 id，因此无法携带 `x-rock-session-id`，场景1（Rock 任务外派）的 LLM 调用仍无法归并到父任务会话。本需求把父会话 id 下发给子执行器。

### 2.2 目标

1. Rock 委派时把父会话 id（`request.parent.session.id`）经 env 注入子执行器。
2. 子执行器（nested DSH 的 `cloud-llm-adapter`）优先用注入的父会话 id 作为 `x-rock-session-id`（覆盖自身 session id）。
3. Codex 等外部工具在能力允许时携带该会话 id；不支持则记录限制。

### 2.3 验收条件

- [x] `subagent-dsh-sdk` 把父会话 id 注入子进程 env（`DSH_PARENT_SESSION_ID`）。
- [x] `subagent-codex` 把父会话 id 注入子进程 env（`DSH_PARENT_SESSION_ID`）。
- [x] 子执行器 `cloud-llm-adapter` 读 `DSH_PARENT_SESSION_ID` 覆盖 `x-rock-session-id`。
- [x] 同一父任务会话下的 nested-DSH 执行器 LLM 调用归并到父 `agent_sessions`。
- [x] Codex 自定义 header 能力已文档化限制（见 §5）；相关单测通过。

## 3. 技术方案摘要

- **`subagent-dsh-sdk`**：`start()` 已读 `request.parent.session.header.cwd`，扩展读取 `request.parent.session.id`，并入 `SdkRunSpec.env`（`DSH_PARENT_SESSION_ID`）。
- **`subagent-codex`**：`start()` 读取 `request.parent.session.id`，并入 `CodexRunSpec.env` / `CodexDaemonRunSpec.env`。
- **`cloud-llm-adapter`**：`run()` 解析 `process.env.DSH_PARENT_SESSION_ID`，优先作为 `x-rock-session-id`（无则回退 `options.sessionId`）。

### 影响范围

- **Rock**：`packages/subagent/subagent-dsh-sdk/src/index.ts` / `run.ts`；`packages/subagent/subagent-codex/src/index.ts` / `run.ts` / `daemon.ts`；`packages/rock/cloud-llm-adapter/src/adapter.ts`。
- **后端（Seagull）**：无（REQ-0147 已覆盖）。
- **数据库**：无。
- **API**：无新增（复用 `x-rock-session-id`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0148_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 常驻 daemon（socket 传输）复用连接，env 注入只对「本次 spawn」生效；若 Codex 走 daemon socket，父会话 id 注入时机/方式需进一步确认。
- **已知限制（延后，落地见 [TODO-010](../TODO.md)）**：`subagent-codex` 已把父会话 id（`DSH_PARENT_SESSION_ID`）注入 Codex 子进程 env。已确认 Codex `model_providers` 支持 `env_http_headers`（header 值取环境变量，见 openai/codex PR #1473），可在 Codex relay provider 配置 `env_http_headers."x-rock-session-id" = "DSH_PARENT_SESSION_ID"` 让 Codex 转发该 header；该配置落地前，场景1（Codex 外部执行器）的归并退化为 body `sessionId`/conversation 透传；nested-DSH 执行器（场景2）链路已完整打通。
