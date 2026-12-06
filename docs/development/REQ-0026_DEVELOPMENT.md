# Development: REQ-0026_EVENT_PROVENANCE_E2E

> 日期：2026-11-14
> Requirement：[REQ-0026](../requirement/REQ-0026_EVENT_PROVENANCE_E2E.md)
> Plan：[SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0026_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

Phase 3 事件接口改造落地：事件溯源字段 + 鉴权扩展（Rock 客户端身份）+ 认领校验；端到端契约与 Rock 侧对齐（含已冻结的 `gateway-reporter` / `seagull-identity` / `rock-llm-relay` 契约核对）。

| 交付物 | 位置 | 状态 |
|---|---|---|
| `connector_events` 溯源字段 | `schemas/connector-event.schema.ts` | ✅ done |
| `ingest` provenance 透传 | `modules/connectors/connector-event.service.ts` | ✅ done |
| `ConnectorEventProvenance` 类型 | `modules/connectors/contracts/connector-event.types.ts` | ✅ done |
| report 链路鉴权解析 + 认领校验 | `gateway/connector-gateway.controller.ts` + `connector-gateway.service.ts` | ✅ 测试覆盖 |

## 2. 关键代码改动

- **`connector-event.schema.ts`**：新增 `employeeId?` / `connectorClientId?` / `relayed?`（默认 false），`ingest` 只写非空溯源字段。
- **`connector-event.service.ts`**：`ingest(agentId, sessionId, events, provenance?)` 把 provenance 写入 `tryStoreEvent` 的事件文档（直接路径不传 provenance，行为不变）。
- **`connector-gateway.controller.ts`**：`resolveIdentity` 优先 Bearer client key → `{ clientId, employeeId }`；无 key 回退 `x-seagull-*` header / 事件体 provenance（首版信任，仍受认领校验强制）。
- **`connector-gateway.service.ts`**：`report` 逐事件 `assertClaimedBy(agentBotId, employeeId)`，未认领/他人认领抛 403 中止（不静默降级）。
- **契约核对**：Rock `gateway-reporter` 上报 `{ events: RockReportEvent[] }`（`employeeId/connectorClientId/relayed`）↔ `POST /v1/connectors/report`；`seagull-identity` 拉取 `{ claims }` ↔ `GET /v1/connectors/claims?employeeId=`；`rock-llm-relay` 注入的 `x-seagull-*` header ↔ LLM Proxy 已接受（REQ-004）。

## 3. 验证

- `npx jest apps/agents/src/modules/connectors` → 39 测试通过（含 gateway report 认领校验 403 / session 缺失 rejected / provenance 落库）。
- `npx nest build agents` → exit 0。

## 4. 提交

- 见本 session 最终 commit（REQ-002 + REQ-003 合并提交，详见 §提交）。

## 5. 阻塞项 / 待办

1. **端到端联调（真实 Rock boot）**：宿主机手动联调（Rock 上报 → 云端认领校验 → 事件回流 → 评价闭环）受沙箱限制未跑，契约已按 Rock 冻结实现对齐，待宿主机验证。
2. **员工级 client key 生产下发**：report 链路首版回退事件体 provenance，正式鉴权需 Rock 注入 `clients/register` 生成的 key。
