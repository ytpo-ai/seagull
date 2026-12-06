# Requirement: REQ-0079 Rock 管理

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0079 |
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

云端缺少一个集中查看所有 Rock 实例的页面；connector key 生成时也没有 name 标记机器；`connector_sessions` 未关联 `connectorClientId`，导致「执行中任务数」无法按机器统计。

### 2.2 目标

1. 生成 connector key 时支持 `name` 字段，标记该 key 对应哪台机器。
2. 把 Rock 会话关联到具体客户端（`connectorClientId`），并在任务结束（`run.complete`）时完成会话，支撑「执行中任务数」统计。
3. Seagull 前端「任务管理」下新增「Rock 管理」卡片页，列出每个 Rock 的 name / IP / 在线状态 / 是否在执行任务 / 执行中任务数。

### 2.3 验收条件

- [ ] 前端「个人中心」生成 key 时提供 name 输入，透传到 `registerClient(name)`。
- [ ] `connector_sessions` 增加 `connectorClientId`、`employeeId` 字段；`registerSession` 解析 bearer 写入。
- [ ] `run.complete` 事件到达时将对应 session 置为 `completed`。
- [ ] Rock `rock-tasks.registerSession` 携带 bearer key。
- [ ] 新增 `GET /connectors/clients/all`（管理员，分页 + 筛选 + 搜索），返回 `RockInfo[]`（含 `online`/`executingTaskCount`）。
- [ ] 新增 `GET /connectors/clients/:clientId`（详情，含 `executingTasks`）。
- [ ] 前端新增 `RockManagement` 卡片页 + 路由 `/rock-management` + 侧边栏「任务管理 → Rock 管理」菜单项 + `connectorService.listRocks`。

## 3. 技术方案摘要

- 会话关联：`connector-session.schema.ts` 增加 `connectorClientId`/`employeeId`；`ConnectorGatewayController.registerSession` 解析 bearer 身份传给 service；`ConnectorEventService` 在 `run.complete` 时 `completeSession`。
- 查询：`ConnectorsInternalController` 新增管理员端点，聚合 `connector_clients` + `connector_sessions`（`connectorType='rock'` 且 `status='active'` 按 `connectorClientId` 分组）。
- UI 形态：见 [docs/product/ui/ROCK_MANAGEMENT.md](../product/ui/ROCK_MANAGEMENT.md)（卡片）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/schemas/connector-session.schema.ts`、`modules/connectors/connector-session.service.ts`、`modules/connectors/connector-event.service.ts`、`modules/connectors/gateway/*`、`modules/connectors/connectors-internal.controller.ts`、`connector-client.service.ts`
- **前端**：`app/frontend/src/pages/PersonalCenter.tsx`、新增 `pages/RockManagement.tsx`、`App.tsx`、`components/Layout.tsx`、`services/connectorService.ts`
- **Rock**：`packages/rock/rock-tasks/src/index.ts`
- **数据库**：`connector_sessions` 增加两个可选字段
- **API**：新增 `GET /connectors/clients/all`、`GET /connectors/clients/:clientId`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0079_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 「执行中任务数」= 该 client 的 active rock 会话数；「是否在执行任务」= count > 0。
- 页面为只读监控（UI.md §5.3.11 例外），吊销 key 仍在「个人中心」。
