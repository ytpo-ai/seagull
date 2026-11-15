# Requirement: CONNECTOR_REQ-015_SESSION_LAUNCH_EVENT_FLOW

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-015 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_TASK_CARD_EXECUTE_PLAN](../plan/ROCK_TASK_CARD_EXECUTE_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-16 |
| 最后更新 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

REQ-014 落地了任务卡片化 + 执行按钮，但「执行」按兜底回退为 A（仅分配 owner=bot + `in-progress`）。真正的 B 链路——启动 bot 的 thin-relay 会话、委派给绑定外部工具（codex/pi/dsh）、执行事件经 `gateway-reporter` 回流 Seagull——尚未打通。

### 2.2 目标

1. 「执行」在分配后，为所选 bot 启动一个 thin-relay 会话并把任务作为首条消息灌入。
2. thin-relay 经 `tool-subagent` 委派给绑定的外部工具执行。
3. 执行产生的 session 事件经 `gateway-reporter` 上报 Seagull 且被认领校验接受（需 `connector_sessions` 注册）。

### 2.3 验收条件

- [ ] 执行后后端分配 owner=bot + `in-progress`，并启动该 bot 的 thin-relay 会话（sessionId=botId）。
- [ ] 任务标题+描述作为首条 user 消息灌入会话，触发 thin-relay 委派外部工具。
- [ ] 会话事件经 gateway-reporter POST 到 `/v1/connectors/report`，Seagull 认领校验通过并入库。
- [ ] 相关单测/`tsc`/`build` 通过；真机（3087 Rock + 3100 Seagull）联调验证。

## 3. 技术方案摘要

- **Rock host（`rock-tasks.runTask`）**：分配后追加会话拉起——`ctx.agentPresets.resolve('rock')` → `ctx.agentPresets.acquireScope` → `ctx.agents.create({ sessionId: botId, agentOptions: { provider: seagull-cloud, model: seagull-relay }, setup: (agentCtx) => ctx.agentPresets.mount(agentCtx, 'rock') })` → `handle.agent.followup(createUserMessage({ content: [{ type: 'text', text: 标题+描述 }], source: { kind: 'user' } }))`（参照 `packages/experimental/webhook/src/session.ts`）。
- **Rock host（会话注册）**：`runTask` 在启动会话后，调用后端会话注册端点，把 `sessionId ↔ botId` 写入 `connector_sessions`，使 `report()` 能解析 agentId 做认领校验。
- **后端**：新增/适配 `POST /v1/connectors/gateway/sessions`（connector-client key 鉴权）注册 `connector_sessions`（sessionId + agentId=botId）。

### 影响范围

- **后端**：`connectors/gateway`（新增 session 注册端点）。
- **前端（Rock）**：`rock-tasks` host（`runTask` 会话拉起 + 注册）；`rock-tasks` package.json 增依赖（`dsh-agent`/`dsh-agent-preset-registry`/`dsh-llm`/`dsh-session`/`dsh-brand`）。
- **数据库**：`connector_sessions` 写入（复用既有集合）。
- **API**：新增 `POST /v1/connectors/gateway/sessions`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-015_DEVELOPMENT.md) | 进行中（会话/注册/事件回流已通，thin-relay 委派 codex 待后续） |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **per-bot 工具绑定**：`rock` preset 当前 `tool-subagent` 硬编码 `provider: codex`。第一版先以 codex 为默认绑定打通链路；按 bot 绑定 codex/pi/dsh 留作后续 refinement。
- **会话拉起需真机验证**：本需求依赖运行中的 Rock（3087）与 Seagull（3100）联调。
