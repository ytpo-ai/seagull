# Plan: ROCK_MANAGEMENT_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-18 |

## 2. 背景

Rock（员工本地工作台，ConnectorClient）目前到 Seagull 没有独立心跳：云端只能靠 `lastSeenAt`（每次鉴权顺带刷新）或 gateway-reporter 的批量事件上报（仅在有事件时）间接感知 Rock 存活，无法可靠判断「哪个 Rock 在线/离线」；connector key 生成时也没有 name 标记机器；云端缺少一个集中查看所有 Rock 实例（名称 / IP / 在线状态 / 执行中任务）的页面。

## 3. 目标

1. Rock 定时心跳上报 Seagull，云端据此推导在线状态并记录来源 IP。
2. 生成 connector key 时支持 `name` 字段，标记该 key 对应哪台机器。
3. Seagull 前端「任务管理」下新增「Rock 管理」卡片页，列出每个 Rock 的 name / IP / 在线状态 / 是否在执行任务 / 执行中任务数。

## 4. 执行步骤

1. [ ] 后端：`connector_clients` 增加 `ipAddress`/`lastHeartbeatAt`；新增 `POST /v1/connectors/heartbeat`（bearer key 鉴权，写 `lastHeartbeatAt` + 服务端捕获 `req.ip`）。
2. [ ] 后端：`connector_sessions` 增加 `connectorClientId`/`employeeId`；`registerSession` 解析 bearer 写入；`run.complete` 到达时完成会话；新增 `GET /connectors/clients/all`（管理员，聚合 online / 执行中）。
3. [ ] Rock：新增 `@rock/rock-heartbeat` 插件（定时心跳）；`cordis.patch.yml` 挂载；`rock-tasks.registerSession` 携带 bearer。
4. [ ] 前端：`PersonalCenter` 生成 key 增加 name 输入。
5. [ ] 前端：新增 `RockManagement` 卡片页 + 路由 `/rock-management` + 侧边栏「任务管理」菜单项 + `connectorService.listRocks`。
6. [ ] 测试 + lint + typecheck / build 验证。
7. [ ] commit + 文档更新（feature 追溯表 + dailylog）。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0078 | Rock 心跳与在线状态 | [链接](../requirement/REQ-0078_ROCK_HEARTBEAT.md) | in-progress |
| REQ-0079 | Rock 管理（key name + 会话关联 + 卡片页） | [链接](../requirement/REQ-0079_ROCK_MANAGEMENT.md) | in-progress |

## 6. 关键影响点

- **后端**：`app/backend/apps/agents/src/modules/connectors/`（schema + gateway controller/service + event service + internal controller）
- **前端**：`app/frontend/src/`（PersonalCenter + RockManagement + 路由/侧边栏 + connectorService）
- **Rock**：`workspace/rock/packages/rock/`（新增 rock-heartbeat + 改 rock-tasks）+ `packages/bundle/rock-app/cordis.patch.yml`
- **数据库**：`connector_clients`（+ipAddress/lastHeartbeatAt）、`connector_sessions`（+connectorClientId/employeeId）
- **API**：新增 `POST /v1/connectors/heartbeat`、`GET /connectors/clients/all`、`GET /connectors/clients/:clientId`
- **文档**：`docs/product/ui/ROCK_MANAGEMENT.md`（已确认，卡片形态）

## 7. 风险与依赖

- 心跳间隔 / 在线阈值默认 30s / 90s，先以常量实现（后续可配置）。
- 执行数口径：按「active 的 rock 会话数」统计，依赖 `run.complete` 收尾；thin-relay 一任务一会话，语义正确。
- Rock 心跳身份依赖 `rock-onboarding` 提供 `baseUrl` + connector key；无 key 时静默跳过。
- `connector_sessions` 当前无 `connectorClientId`，需在 registerSession 补上；执行数统计依赖该字段。

## 8. 备注

- 关联 UI 描述文档：[docs/product/ui/ROCK_MANAGEMENT.md](../product/ui/ROCK_MANAGEMENT.md)（卡片形态）。
- 关联技术协议：[docs/technical/AGENT_CONNECTOR_PROTOCOL.MD](../technical/AGENT_CONNECTOR_PROTOCOL.MD)。
