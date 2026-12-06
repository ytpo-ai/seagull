# Plan: CONNECTOR_UI_KEY_AND_CLAIM_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-15 |

## 2. 背景

Connector（Rock 工作台 + ConnectorGateway + 认领模型）的云端侧（REQ-0025/REQ-0026）已落地：`seat_claims`（agent bot ↔ 员工认领关系）、`connector_clients`（员工级 `sk-connector-*` key）两个集合及 service/外部 `/v1/connectors/*` 端点都在 agents 服务。但 **Seagull Web UI 尚无任何入口**：员工无法在界面上生成自己的 Connector Key，也无法认领/释放 agent bot。当前只能直接 curl `/v1/connectors/*` 外部端点（该通道无员工 JWT 鉴权，`employeeId` 由请求体携带，不适合直接给 UI 用）。

本计划补齐员工侧的两块 UI 交互，并新增**内部鉴权端点**作为 UI 的安全入口。

## 3. 目标

1. 员工在 Web UI 生成 / 查看 / 吊销自己的 Connector Key（`sk-connector-*`）。
2. 员工在 Agent 管理页的 Agent 卡片上认领 / 释放 agent bot。
3. 认领范围约束：默认仅 `manager` / `executor` / `intern` 可被认领，`core_kernel`（核心层）不可认领。
4. 内部端点从网关签名上下文解析 `employeeId`，杜绝「任意指定员工」越权。

## 4. 执行步骤

1. [ ] 后端（agents）：`ConnectorClientService` 补 `listByEmployee(employeeId)` / `revoke(clientId, employeeId)`。
2. [ ] 后端（agents）：新增 `ConnectorsInternalController`（`@Controller('connectors')`），`employeeId` 一律取自 `req.userContext`，暴露 clients 生成/列表/吊销 + claims 认领/释放/列表；认领时按 `resolveRoleTier(roleCode) !== 'core_kernel'` 做范围校验。
3. [ ] 后端（gateway）：`resolveTarget` 增加 `/api/connectors` → agents。
4. [ ] 前端：新增 `connectorService`（registerClient/listClients/revokeClient/listClaims/claim/release/listAllClaims）。
5. [ ] 前端：新增「个人中心」页（Connector Key 生成/列表/吊销），用户菜单入口指向该页。
6. [ ] 前端：Agent 卡片新增认领/释放交互（仅对可认领 agent 展示）；管理员认领时弹成员选择可代分配。
7. [ ] 测试 + feature 追溯表 + commit。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0028 | Web UI：员工 Connector Key 生成 + agent bot 认领交互 | [链接](../requirement/REQ-0028_UI_KEY_AND_CLAIM.md) | in-progress |

## 6. 关键影响点

- **后端**：`connector-client.service.ts` 扩展；新增 `connectors/connectors-internal.controller.ts`；`connectors.module.ts` 接线。
- **前端**：新增 `connectorService.ts`；`Layout.tsx` 用户菜单；`AgentCard.tsx` / `Agents.tsx` 认领交互。
- **数据库**：无新增集合（复用 `connector_clients` / `seat_claims`）。
- **API**：新增内部 `/api/connectors/*`（经 gateway 鉴权 + 签名上下文）。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表；本 plan；requirement；development。

## 7. 风险与依赖

- **鉴权是重点**：内部端点只信 `req.userContext.employeeId`，不得从 body 取 `employeeId`。
- **职级双轨**：当前 `Agent.tier` 仍是旧 3 级（`leadership/operations/temporary`），认领范围按 connectors 已有的 4 级 `resolveRoleTier`（`core_kernel/manager/executor/intern`）判定，不迁移旧 3 级代码。
- **agent bot 边界**：无独立 bot 标记，第一版以「全部 active agent（roleCode 非 core_kernel）」为可认领对象。
- **Rock 侧 key 注入**（gateway-reporter 等消费 `sk-connector-*`）不在本次范围。
- **不引入 `organizationId`**（遵循项目红线）。

## 8. 备注

- 交接（handoff）为跨员工操作，本次不做。
- `connector_clients` 数据保留在 agents 服务（与 ConnectorGateway 消费方同置），本次不迁移。
