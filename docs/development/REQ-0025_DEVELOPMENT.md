# Development: REQ-0025_SEAT_CLAIM_GATEWAY

> 日期：2026-11-14
> Requirement：[REQ-0025](../requirement/REQ-0025_SEAT_CLAIM_GATEWAY.md)
> Plan：[SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0025_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

Phase 2 云端适配落地：认领模型（D-033）+ ConnectorGateway + Rock 客户端身份（员工级）。

| 交付物 | 位置 | 状态 |
|---|---|---|
| `seat_claims` 集合 | `schemas/seat-claim.schema.ts` | ✅ done |
| `SeatClaimService`（claim/release/handoff/list/resolve/assert） | `modules/connectors/seat-claim/seat-claim.service.ts` | ✅ 7 测试通过 |
| `SeatClaimController`（claims 管理 + 下发认领关系） | `modules/connectors/seat-claim/seat-claim.controller.ts` | ✅ done |
| `connector_clients` 集合（员工级身份） | `schemas/connector-client.schema.ts` | ✅ done |
| `ConnectorClientService`（register/resolveClientByKey） | `modules/connectors/connector-client/connector-client.service.ts` | ✅ 2 测试通过 |
| `ConnectorGatewayService`（report/syncClaims/pollTasks） | `modules/connectors/gateway/connector-gateway.service.ts` | ✅ 5 测试通过 |
| `ConnectorGatewayController`（report/clients/register/gateway/tasks） | `modules/connectors/gateway/connector-gateway.controller.ts` | ✅ done |
| `WorkQueueService.listByOwners` | `modules/work-queue/work-queue.service.ts` | ✅ done |

## 2. 关键代码改动

- **`SeatClaimService.claim`**：排他认领三段式——先 `findOne` 命中同员工幂等返回 / 异员工抛 `ConflictException`；未命中 `create`，并发竞争靠 `agentBotId` 唯一索引 11000 兜底后回读仲裁。
- **`SeatClaimService.handoff`**：`findOneAndUpdate({ agentBotId, employeeId: fromEmployeeId }, { $set: { employeeId: toEmployeeId } })` 原子条件更新，from 不符抛冲突（防换人竞态）。
- **`ConnectorClientService`**：员工级 key `sk-connector-` 前缀，SHA-256 hash 存储，`resolveClientByKey` → `{ clientId, employeeId }`；与 agent 级 `sk-agent-` 分层。
- **`ConnectorGatewayService.report`**：逐事件 `findSession → agentBotId → assertClaimedBy → connectorEventService.ingest(provenance)`；`syncClaims` 返回 `{ claims }`（Rock 契约）；`pollTasks` 用 `listByOwners(认领 bot 集合)`。
- **接线**：`connectors.module.ts` 注册 2 个新 schema + 3 个新 provider/controller，导入 `WorkQueueModule`。

## 3. 验证

- `npx jest apps/agents/src/modules/connectors` → 9 套件 39 测试全部通过。
- `npx nest build agents` → exit 0（类型检查通过）。
- `npx eslint <改动文件>` → 0 error。

## 4. 提交

- 见本 session 最终 commit（REQ-002 + REQ-003 合并提交，详见 §提交）。

## 5. 阻塞项 / 待办

1. **认领端点鉴权**：v1 `/v1/connectors/claims*` 与 work-queue 一致（employeeId 由请求体携带），生产需接内部鉴权/员工上下文。
2. **Rock 注册 key 下发**：`clients/register` 生成员工级 key 后，key 注入 Rock（`gateway-reporter` / `seagull-identity` / `rock-llm-relay` 的 auth）待端到端联调补齐。
