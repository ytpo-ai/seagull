# Requirement: CONNECTOR_REQ-002_SEAT_CLAIM_GATEWAY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-002 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorGateway / 认领模型） |
| 所属 Plan | [SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | done |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

M4 B 轨重规划后，云端需补齐两块能力，把「agent bot 虚拟席位」落到「人类员工认领 → 本地 Rock 执行」的闭环：

1. **认领模型（D-033）**：Seagull 注册的 agent bot 是无执行能力的虚拟席位，由人类员工排他认领、长期绑定、独立会话。
2. **ConnectorGateway**：云端网关，接收 Rock 出站上报、反向推送任务、下发认领关系。

本需求落地 Phase 2 的云端适配，与 Rock 侧已冻结的契约对接（`seagull-identity` 拉取 `{ claims }`、`gateway-reporter` 批量上报 `RockReportEvent`）。

### 2.2 目标

1. **认领模型**：新增 `seat_claims` 集合（agent bot ↔ 员工，排他 + 长期绑定），并提供认领/释放/显式交接/查询/任务路由/认领校验。
2. **ConnectorGateway**：新增 `modules/connectors/gateway/`，接收 Rock 出站上报 + 反向推送任务 + 下发认领关系。
3. **Rock 客户端身份（员工级）**：新增 `connector_clients` 集合，register 生成员工级 key，事件链路据此解析 `employeeId`（与 agent-key 区分）。

### 2.3 验收条件

- [x] `seat_claims` 集合：`agentBotId` 唯一（排他），重复认领冲突仲裁；同员工重复认领幂等。
- [x] 认领释放/显式交接：仅认领员工可释放；交接用原子条件更新，from 不符抛冲突。
- [x] 任务路由：`resolveEmployeeByBot(agentBotId)` 把 owner=bot 解析到认领员工。
- [x] 下发认领关系：`GET /v1/connectors/claims?employeeId=` 返回 `{ claims }`（与 Rock seagull-identity 契约一致）。
- [x] ConnectorGateway 接收上报：`POST /v1/connectors/report` 批量接收 `RockReportEvent`，eventId 幂等。
- [x] ConnectorGateway 反向推送任务：`GET /v1/connectors/gateway/tasks?employeeId=` 返回认领 bot 的活跃工作队列。
- [x] Rock 客户端身份：`POST /v1/connectors/clients/register` 生成员工级 key，`resolveClientByKey` 解析 employeeId。
- [x] 相关单元测试通过；`CONNECTOR` 追溯表登记。

## 3. 技术方案摘要

- **`seat_claims`**：`{ agentBotId(unique), employeeId, claimedAt }`。排他由唯一索引 + 显式冲突检测保证；`claim` 幂等（同员工）/冲突（异员工）/并发兜底（唯一索引 11000 回读仲裁）。
- **`SeatClaimService`**：`claim` / `release` / `handoff` / `listByEmployee` / `findByBot` / `resolveEmployeeByBot` / `assertClaimedBy`。
- **`connector_clients`**：`{ clientId(unique), employeeId, keyHash(unique), keyPrefix, name, isActive, lastSeenAt }`；`sk-connector-` 前缀 key（员工级），与 agent 级 `sk-agent-` 分层。
- **`ConnectorGatewayService`**：`report(events, identity)`（逐事件解析 session→bot→认领校验→复用 ConnectorEventService 路由）、`syncClaims(employeeId)`（返回 `{ claims }`）、`pollTasks(employeeId)`（按认领 bot 拉工作队列）。
- **任务路由查询**：`WorkQueueService.listByOwners(owners, statuses)` 新增，owner ∈ 认领 bot 集合。

### 影响范围

- **后端（seagull）**：新增 `seat-claim.schema.ts` / `connector-client.schema.ts` + `seat-claim/` / `connector-client/` / `gateway/` 三组 service/controller；`connectors.module.ts` 接线；`work-queue.service.ts` 新增 `listByOwners`。
- **数据库**：新增 `seat_claims`、`connector_clients` 两个集合。
- **API**：`POST/GET/DELETE /v1/connectors/claims*`、`POST /v1/connectors/report`、`POST /v1/connectors/clients/register`、`GET /v1/connectors/gateway/tasks`。
- **Rock（独立仓库）**：无改动（契约已冻结，本需求按契约落地云端）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-002_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：认领排他/离线不解除/长期绑定/独立会话（D-033）为不可妥协规则；换人走显式交接（release/handoff）。
- **风险**：认领端点的 v1 鉴权与 work-queue 一致（`/v1/*` 外部通道，employeeId 由请求体携带）；员工级 client key 仅用于 report 链路，认领管理端点待后续接入内部鉴权。
- **依赖**：REQ-003（认领校验 + 事件溯源）复用本需求的 `SeatClaimService.assertClaimedBy` 与 `connector_clients` 员工级身份。
