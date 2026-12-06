# Development: REQ-0016_SDK_EVENT_INGESTION（SDK 事件上报 + 薄 SDK）

> 关联 Plan：`docs/plan/SEAGULL_CP_M3_EVENT_INGESTION_PLAN.md` · Requirement：`docs/requirement/REQ-0016_SDK_EVENT_INGESTION.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0016_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地 SDK 事件上报通路（P3 + P4）：

- `POST /v1/connectors/sessions/:id/events`：单条 / 批量 / `{ events: [...] }` 三种形态。
- 四类事件 schema（`session.*` / `llm.*` / `tool.*` / `step.*`，含 `run.complete`）。
- `eventId` 幂等（S2）：`connector_events.eventId` 唯一索引去重，重复上报不重复计数/不重复触发。
- 来源校验（B4）：复用 Agent Key Bearer 鉴权 + session 归属校验，拒绝跨 agent 越权上报。
- `run.complete` 冲刷屏障（B2）：complete 到达后 30s 窗口聚合末批 `llm.usage`，再写 `run.completed` 标记。
- 去向：`tool.*` → `agent_action_logs`；`llm.usage` → `agent_messages`（usage 聚合）；`run.complete` → 冲刷后写标记（M4 评价入口预留）。
- 薄 TS SDK（P4）：`@seagull/agent-sdk`（`SeagullClient`，`sessions.create/getContext/emit/emitBatch/complete`）。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 原始事件存储 | 新增 `connector_events` 集合（eventId 唯一），作为「回流」真相源 + 幂等 + 可回放/审计 |
| 幂等实现 | 依赖 Mongo 唯一索引 + 捕获 11000 重复键（duplicates 计数，不抛错） |
| 来源校验 | 鉴权（controller）→ `assertOwnedSession`（service）双层；首版不做 HMAC 签名（B4） |
| 冲刷屏障（B2） | 进程内 `Map<sessionId, timer>` + 30s `setTimeout`，flush 时聚合该 session 全部 `llm.usage` |
| llm.usage 去向 | 写 `agent_messages`（id=eventId、role=assistant、tokens + cost），复用 llm-proxy 的 usage 聚合口径（`sumCost`） |
| 完整评价/记忆整理 | 属 M4；M3 只回流 + 写 `run.completed` 标记，供 M4 消费 |

## 3. 实现改动

- `schemas/connector-event.schema.ts`：`connector_events` 集合（eventId 唯一 + sessionId/timestamp + agentId/type/createdAt 索引）。
- `modules/connectors/contracts/connector-event.types.ts`：四类事件 payload 类型 + `IngestEventsBody` / `IngestResult`。
- `modules/connectors/connector-event.service.ts`：ingest（幂等 + 来源校验 + 去向路由 + 冲刷屏障）。
- `modules/connectors/connector-event.controller.ts`：`POST /v1/connectors/sessions/:id/events`。
- `connectors.module.ts`：注册 schema + service + controller。
- `libs/agent-sdk/src/index.ts`：`SeagullClient` 薄封装（fetch + Bearer key）。
- `tsconfig.json` + `package.json`：`@libs/agent-sdk` 路径别名（build + jest）。

## 4. 验证结果

- `connector-event.service.spec.ts` 5 用例通过：tool.call 落 action-log、eventId 幂等去重、llm.usage 落 agent_messages、归属不匹配抛 Forbidden、缺字段事件被拒。
- `libs/agent-sdk/src/index.spec.ts` 3 用例通过：create/emit URL 与鉴权、非 2xx 抛服务端 message。
- `build:agents` + `build:gateway` 编译通过；ESLint 通过；connectors 模块 24 用例全绿。

## 5. 遗留 / 待确认

- **事件丢失重试**：S2 要求「事件丢失重试」——SDK 层未做自动重试（薄封装不承载业务逻辑）；重试策略由外部工具自行决定，幂等由 eventId 保证。可观测的事件丢失率指标未接入（需 message-center/指标基建）。
- **记忆抽取触发**：`step.complete`/`run.complete` 触发 `MemoryWriteService` 抽取的完整链路属 M4（需内容抽取逻辑）。
- **运行时冒烟未做**：编译 + 单测通过，未对活体 MongoDB/Redis/Mem0 做 `nest start` 端到端验证。
