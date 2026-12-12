# Development: REQ-0225_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0225_DEVELOPMENT |
| 关联 Requirement | [REQ-0225](../requirement/REQ-0225_SESSION_TRACE_INGESTION.md) |
| 所属 Feature | [agent/runtime](../feature/AGENT_RUNTIME.md) + [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296） |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-（本任务经 dsh web GUI 执行） |
| 开发日期 | 2026-12-13 |
| 状态 | 已完成 |

## 2. 实现摘要

以 `connector_events`（gateway-reporter 全量事件）为权威轨迹源：

1. Rock 侧 `gateway-reporter/m3.ts` 补齐事件映射，把 DSH 的 `system/user/assistant/tool/step/turn` 事件映射为带 `turn`/`step` 坐标的 M3 事件（`system.message`/`user.message`/`assistant.message`/`tool.call`/`tool.result`/`step.start`/`step.complete`/`turn.start`/`turn.complete`）。
2. 云端 `connector-event.service` 全量重建 `agent_messages + agent_parts`：system/user/assistant 消息 + reasoning/tool_call/tool_result/step_start/step_finish parts，按 `eventId` 幂等；工具事件仍落 action-logs。
3. `connector-gateway.report()` 对未注册的 chat 会话按 sessionId 幂等兜底建 `connector_sessions`，不再整批拒收。
4. LLM Proxy 直通降级为只回 usage/cost/llm_logs（+ 会话级 token/cost 增量聚合），不再双写 user/assistant 消息。
5. `agent_messages` 新增 `turn` 字段、`agent_parts` 新增 `turn` 字段；前端 Session 抽屉按 turn 分组、消息头展示 turn/step。

## 3. 代码改动点

### Rock（`rock/` 独立 git 仓库）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/gateway-reporter/src/m3.ts` | 补齐 `system.message`/`user.message`/`assistant.message`/`tool.call`/`tool.result`/`step.start`/`step.complete`/`turn.start`/`turn.complete` 映射，payload 带 `turn`/`step`/`text`/`reasoning`/`toolCalls`/`tokens` |
| `packages/rock/gateway-reporter/tests/m3.spec.ts` | 断言每种事件 type + payload 字段齐全 |

### 后端（`app/backend/apps/agents`）

| 文件 | 改动说明 |
|------|----------|
| `schemas/agent-message.schema.ts` | 新增 `turn?: number` + `{ sessionId, turn, stepIndex }` 索引 |
| `schemas/agent-part.schema.ts` | 新增 `turn?: number` |
| `modules/connectors/connector-session.service.ts` | 新增 `ensureSession`（幂等 upsert，供 report() 兜底建 chat 会话） |
| `modules/connectors/gateway/connector-gateway.service.ts` | `report()` 对未注册会话调 `ensureSessionForReport` 兜底建 session 后继续认领校验/路由 |
| `modules/connectors/connector-event.service.ts` | `routeEvent` 全量路由：新增 system/user/assistant 消息 + tool/step parts 重建（确定性 assistant 消息 id 挂载 parts），保留 llm.usage/run.complete 兼容 |
| `modules/connectors/connectors.module.ts` | 注册 `AgentPart` model |
| `modules/connectors/llm-proxy/llm-proxy.service.ts` | 移除直通 user/assistant 消息落库，保留 llm_logs + 会话级 token/cost 增量聚合 |
| `modules/runtime/runtime-persistence.service.ts` | session 详情投影带 `turn`，按 turn/stepIndex 排序；part 视图带 `turn` |

### 前端（`app/frontend`）

| 文件 | 改动说明 |
|------|----------|
| `services/agentService.ts` | `AgentRuntimeSessionMessage`/`AgentRuntimeSessionPart` 新增 `turn?` |
| `components/agent-detail/hooks/useSessionState.ts` | 消息按 `turn` 分组、组内按 turn/stepIndex/sequence 排序 |
| `components/agent-detail/SessionDrawer.tsx` | 分组标题显示「第 N 轮」；消息头新增 turn 徽标 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_messages.turn` | 新增（第几轮） |
| `agent_parts.turn` | 新增（与所属 message 对齐） |

## 4. 验证结果

- [x] 后端 Jest：connector-event / connector-gateway / llm-proxy / connector-session / runtime-persistence 全通过（43 项）
- [x] Rock vitest：gateway-reporter 全通过（13 项）
- [x] 前端 `tsc --noEmit` + `vite build` 通过
- [x] 后端 `nest build agents` + eslint（改动文件）通过

## 5. 踩坑记录

- `@deepseek-ai/dsh-session` 不导出 `ContentBlock`（仅重导出消息类型），m3.ts 文本拍平改用局部 `TextBlockView` 结构类型，避免新增 dsh-llm 依赖。
- `user/message` 事件数据不含 `turn`/`step`，云端用 `turn.start` 事件维护 `currentTurn` 回填 user 消息的 `turn`。
- LLM Proxy 直通移除 assistant 消息后，会话级 cost/token 聚合改经 `$inc` 维护，避免 Session 视图 totalCost/totalTokens 归零；quota/usage 页仍读 `agent_messages.cost` 的存量口径未迁移（见遗留风险）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
