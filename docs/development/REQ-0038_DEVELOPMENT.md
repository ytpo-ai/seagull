# 开发记录：REQ-0038_SESSION_LAUNCH_EVENT_FLOW

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0038_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

打通「执行=B」的会话拉起与会话注册链路：`rock-tasks.runTask` 在分配后启动 thin-relay 会话（`ctx.agents.create` + `followup` 灌入任务），并经后端 `registerSession` 端点把 `sessionId↔botId` 写入 `connector_sessions`，使 `gateway-reporter` 上报的事件能被 Seagull `report()` 认领校验接受。

## 2. 代码改动点

### Seagull（`app/backend/apps/agents/src/modules/connectors/`）

| 文件 | 改动 |
|---|---|
| `connector-session.service.ts` | 新增 `registerSession(agentId, sessionId)`（sessionId 由 Rock 指定，`connectorType='rock'`、`scenario='task-execution'`） |
| `gateway/connector-gateway.service.ts` | 新增 `registerSession(employeeId, agentBotId, sessionId)`（校验 bot ∈ 员工可见集合 → 写 `connector_sessions`） |
| `gateway/connector-gateway.controller.ts` | 新增 `POST /v1/connectors/gateway/sessions` |

### Rock（`workspace/rock/packages/rock/rock-tasks/src/index.ts`）

| 改动 |
|---|
| `runTask` 拆为 `assignTask`（后端 run 端点）+ `launchSession` |
| `launchSession`：`ctx.agentPresets.resolve('rock')` → `acquireScope` → `ctx.agents.create({ sessionId: ${botId}-${uuid}, agentOptions: { provider: seagull-cloud, model: seagull-relay, agentId: botId }, setup: mount('rock') })` → `followup(createUserMessage({ 任务标题+描述 }))` → `registerSession` |
| **关键修复**：`agentPresets`/`agents` 用 `ctx.get(...)` 而非属性代理 `ctx.agents`/`ctx.agentPresets`（属性代理对未在 `inject` 声明的服务拓扑敏感，运行时返回 `undefined` → `TypeError`）；加步骤级日志 |

## 3. 验证

- **代码级**：Seagull `tsc`/`nest build`/jest 通过（gateway 8 测试含 `registerSession`）；Rock `tsc`/`oxlint`/`tsdown` 通过。
- **运行时（2026-11-16 04:19，3087 Rock + 3100 Seagull 联调）**：
  - 后端日志 `POST /v1/connectors/gateway/tasks/:id/run 201` → `POST /v1/connectors/gateway/sessions 201` → `POST /v1/connectors/report 200`。
  - `connector_sessions` 新增 `69a04a2574989e4972c4cbb9-<uuid>` → Coder-X。
  - `connector_events` 18 条：`session.start → step.start → user/message → request/header（tools=[subagent_codex, working_directory]）→ assistant/attempt → step.complete → run.complete`。

## 4. 待办 / 已知问题

- **thin-relay LLM → 触发 codex 委派仍未打通**：本次会话验证到「会话拉起 + 事件回流」通，但 thin-relay 的模型在测试中**直接回文本、未调用 `subagent_codex`**（`connector_events` 无 `tool.call`）。后续调试（agentId 是否传成 botId、工具调用是否被流式回传）见 [CONNECTOR 任务分发链路调试](../fix/2026-11-16-connector-task-distribution-debugging.md) 的两个假设 A/B。
- **次要 bug**：`gateway-reporter` 把 `run.complete` 的 `outcome` 对象 `String()` 成 `[object Object]`，应 JSON 序列化。
- 测试数据 `e2e-test-session-1`/`e2e-event-1` 待清理；rock `pnpm-lock.yaml` 未同步 rock-tasks 新增依赖（下次 `pnpm install` 补）。
