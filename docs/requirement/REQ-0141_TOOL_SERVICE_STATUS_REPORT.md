# Requirement: REQ-0141 外部工具服务状态上报 Seagull + 云端存储

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0141 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TOOL_SERVICE_STATUS_PLAN](../plan/ROCK_TOOL_SERVICE_STATUS_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-25 |
| 最后更新 | 2026-11-25 |

## 2. 需求描述

### 2.1 背景

REQ-0140 让 Rock 能周期探测外部工具服务在线状态。但该状态目前只存在本地（内存 + `.rock/tool-inventory.json`），云端无法感知「某员工的哪个工具服务在线/离线」。本需求补「上报 + 云端存储」链路。

### 2.2 目标

1. Rock 在工具服务状态变化时，把 `{ tools: [{ id, running, version?, lastCheckedAt }] }` POST 到 Seagull，鉴权复用 connector key（bearer）。
2. Seagull 新增 `POST /v1/connectors/tool-status`，接收并按 clientId 落库（upsert）。
3. Rock 详情（`getDetail`）回显该客户端最新工具状态（最小改动，不做新管理 UI）。

### 2.3 验收条件

- [ ] Rock：`rock-tool-inventory` 在状态变化时上报（`reportToolStatus` 配置开关，默认开；复用 `rockOnboarding.getRecord()` 的 baseUrl/key；best-effort；无 key 静默跳过）。
- [ ] Seagull：新增 `connector-client-tool-status.schema.ts`（collection `connector_client_tool_statuses`，clientId 唯一 upsert）。
- [ ] `ConnectorClientService.reportToolStatus(clientId, employeeId, tools)` 按 clientId upsert。
- [ ] `ConnectorGatewayController` 新增 `@Post('tool-status')`：bearer key → `resolveClientByKey` → `reportToolStatus`，返回 `{ ok: true }`；无/无效 key 返回 `{ ok: false }`（对齐 heartbeat 语义）。
- [ ] `getDetail()`（Rock 详情）回显最新工具状态。
- [ ] 单测：controller 鉴权失败/成功、service upsert 语义。

## 3. 技术方案摘要

- **Seagull 端**：`connector-client-tool-status.schema.ts`（新增）+ `connector-client.service.ts`（`reportToolStatus` + `getDetail` 回显）+ `connector-gateway.controller.ts`（`@Post('tool-status')`）+ `connectors.module.ts`（注册 schema）。
- **Rock 端**：`rock-tool-inventory` 内（复用 poller 的状态变化回调）上报。

### 影响范围

- **后端**：`app/backend/apps/agents/src/schemas/connector-client-tool-status.schema.ts`（新增）、`modules/connectors/connector-client/connector-client.service.ts`、`modules/connectors/gateway/connector-gateway.controller.ts`、`modules/connectors/connectors.module.ts`。
- **Rock**：`packages/rock/rock-tool-inventory`（上报通道）。
- **数据库**：新增 collection `connector_client_tool_statuses`。
- **API**：新增 `POST /v1/connectors/tool-status`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0141_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 鉴权与 `rock-heartbeat` 的 `POST /v1/connectors/heartbeat` 一致：bearer connector key；无 key 静默跳过。
- 上报触发：状态变化时上报（可配 `reportIntervalMs` 做兜底节流）；避免 10s 固定全量 POST。
- 本需求不做 Seagull 管理端新 UI（Rock 管理页工具状态列留后续）。
