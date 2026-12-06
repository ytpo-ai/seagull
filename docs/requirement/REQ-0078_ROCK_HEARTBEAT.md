# Requirement: REQ-0078 Rock 心跳与在线状态

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0078 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_MANAGEMENT_PLAN](../plan/ROCK_MANAGEMENT_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-progress |
| 创建日期 | 2026-11-18 |
| 最后更新 | 2026-11-18 |

## 2. 需求描述

### 2.1 背景

Rock（员工本地工作台）到 Seagull 目前没有独立心跳：云端只能靠 `lastSeenAt`（每次鉴权顺带刷新）或 gateway-reporter 的批量事件上报（仅在有事件时）间接感知存活，无法可靠判断「哪个 Rock 在线/离线」。

### 2.2 目标

1. Rock 定时（默认 30s）向 Seagull 发心跳，云端据此维护 `lastHeartbeatAt` 并记录来源 IP。
2. 云端能推导每个 Rock 的在线状态（`online = lastHeartbeatAt 距 now ≤ 阈值`，默认 90s）。
3. 心跳身份沿用 connector key（bearer），无 key 时静默跳过。

### 2.3 验收条件

- [ ] 新增 `POST /v1/connectors/heartbeat`，bearer key 鉴权，更新 `connector_clients` 的 `lastHeartbeatAt` + `ipAddress`（服务端 `req.ip` 捕获）。
- [ ] `connector_clients` 增加 `ipAddress?`、`lastHeartbeatAt?` 字段。
- [ ] Rock 端新增 `@rock/rock-heartbeat` 插件：复用 `rock-onboarding` 的 `baseUrl`/`key`，按 `heartbeatIntervalMs`（默认 30000）发心跳；无 key 静默跳过；卸载时清理定时器。
- [ ] `rock-app` 的 `cordis.patch.yml` 挂载 `rock-heartbeat`。
- [ ] 心跳请求无需 internal context（走 `/v1/connectors/*` 外部通道，与 report/resolve 一致）。

## 3. 技术方案摘要

- **Seagull 端**：`ConnectorGatewayController` 新增 `@Post('heartbeat')`；复用 `ConnectorClientService.resolveClientByKey` 解析身份，新增 `heartbeat(clientId, ip)` 更新 `lastHeartbeatAt`/`ipAddress`。
- **Rock 端**：新增 `packages/rock/rock-heartbeat` 函数插件（`name`/`inject: ['rockOnboarding']`/`Config`/`apply`），内部 `setInterval` 发 `fetch`，`ctx.effect` 登记清理。
- **Schema**：`connector-client.schema.ts` 增加 `ipAddress`、`lastHeartbeatAt`。

### 影响范围

- **后端**：`app/backend/apps/agents/src/schemas/connector-client.schema.ts`、`modules/connectors/connector-client/connector-client.service.ts`、`modules/connectors/gateway/connector-gateway.controller.ts`
- **Rock**：新增 `packages/rock/rock-heartbeat`（含 tests/README/package.json/tsconfig）、`packages/bundle/rock-app/cordis.patch.yml`
- **数据库**：`connector_clients` 增加两个可选字段
- **API**：新增 `POST /v1/connectors/heartbeat`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0078_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 在线阈值 / 心跳间隔先以常量实现（`ROCK_HEARTBEAT_INTERVAL_MS` / `ROCK_ONLINE_WINDOW_MS`），后续可做可配置项。
- IP 以服务端 `req.ip` 为准（避免 NAT 下客户端自报不准）。
