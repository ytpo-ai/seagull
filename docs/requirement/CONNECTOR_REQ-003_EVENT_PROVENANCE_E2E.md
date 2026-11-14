# Requirement: CONNECTOR_REQ-003_EVENT_PROVENANCE_E2E

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-003 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorGateway / 认领模型） |
| 所属 Plan | [SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

M3 事件接口是「外部工具 → Seagull」直连，鉴权仅能解析到 `agentId`（bot），解析不出 `employeeId`（员工）；事件无溯源，无法在事件链路上强制「只有认领者能以该 bot 身份上报」。M4 B 轨事件链变为「外部 agent 工具 → Rock → Seagull」，需在事件接口补齐溯源字段 + 认领校验，并把鉴权从 agent-key 扩展为「agent-key（直接）+ Rock 客户端身份（转发）」。

### 2.2 目标

1. **事件溯源**：`connector_events` 增加可选字段 `employeeId` / `connectorClientId` / `relayed`。
2. **鉴权扩展**：区分「直接外部工具」（agent-key → agentId）与「经 Rock 转发」（Rock 客户端 key → employeeId）。
3. **认领校验**：转发路径强制 `seat_claims[agentBotId] == employeeId`。
4. **端到端联调**：认领 → 任务路由 → Rock spawn → 事件回流 → 云端评价闭环（契约对齐 + 测试）。

### 2.3 验收条件

- [x] `connector_events` 支持溯源字段 `employeeId` / `connectorClientId` / `relayed`，`ingest` 透传落库。
- [x] 转发路径（`POST /v1/connectors/report`）认领校验：bot 未被该员工认领时 403。
- [x] 鉴权扩展：report 链路用员工级 client key 解析 `employeeId`；无 key 时回退事件体/header provenance（首版，仍受认领校验强制）。
- [x] 直接外部工具路径（`POST /v1/connectors/sessions/:id/events`）保持 agent-key 鉴权不变。
- [x] 相关单元测试通过；`CONNECTOR` 追溯表登记。

## 3. 技术方案摘要

- **`connector-event.schema.ts`**：新增 `employeeId?` / `connectorClientId?` / `relayed?`（默认 false）。
- **`connector-event.service.ts`**：`ingest(agentId, sessionId, events, provenance?)`，`tryStoreEvent` 把 provenance 写入事件文档。
- **`ConnectorGatewayController.report`**：`resolveIdentity` 优先 Bearer client key（`ConnectorClientService.resolveClientByKey` → employeeId），无 key 回退 header/事件体 provenance；然后 `ConnectorGatewayService.report` 逐事件认领校验 + 复用 `ConnectorEventService.ingest`。
- **认领校验**：`SeatClaimService.assertClaimedBy(agentBotId, employeeId)`，未认领/他人认领抛 403，转发路径中止。
- **端到端联调（契约对齐）**：Rock `gateway-reporter` 上报 `{ events: RockReportEvent[] }`（含 `employeeId/connectorClientId/relayed`）→ `POST /v1/connectors/report`；Rock `seagull-identity` 拉取 `GET /v1/connectors/claims?employeeId=` → `{ claims }`；Rock `rock-llm-relay` 注入的 `x-seagull-*` header 由 LLM Proxy 已接受（REQ-004）。

### 影响范围

- **后端（seagull）**：`connector-event.schema.ts` / `connector-event.service.ts` / `connector-event.types.ts` 溯源扩展；`connector-gateway.controller.ts` 鉴权解析；`connector-gateway.service.ts` 认领校验。
- **数据库**：`connector_events` 增加溯源字段（不新增集合）。
- **API**：`POST /v1/connectors/report` 溯源 + 认领校验；`POST /v1/connectors/sessions/:id/events` 不变。
- **Rock（独立仓库）**：无改动（契约冻结，云端按契约校验）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-003_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：认领校验是转发路径的强制闸门（403 中止），不静默降级；eventId 幂等沿用 M3。
- **风险**：report 链路首版在无 client key 时回退事件体 provenance（信任边界以认领校验兜底）；员工级 client key 的生产下发（Rock 注册 → key 注入 Rock）待联调时补齐。
- **依赖**：`seat_claims` + `connector_clients`（REQ-002）。
