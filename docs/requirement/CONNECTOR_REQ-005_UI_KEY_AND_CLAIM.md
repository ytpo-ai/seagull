# Requirement: CONNECTOR_REQ-005_UI_KEY_AND_CLAIM

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-005 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorGateway / 认领模型） |
| 所属 Plan | [CONNECTOR_UI_KEY_AND_CLAIM_PLAN](../plan/CONNECTOR_UI_KEY_AND_CLAIM_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-15 |
| 分支 | feat/connector-ui-key-claim |

## 2. 需求描述

### 2.1 背景

云端认领模型（`seat_claims`）+ Rock 客户端身份（`connector_clients`）已在 agents 服务落地（REQ-002/003），但 Web UI 无入口：员工无法生成自己的 Connector Key，也无法认领/释放 agent bot。原 `/v1/connectors/*` 是外部通道（`employeeId` 由请求体携带、无员工 JWT），不能直接给 UI 用。

### 2.2 目标

1. **Connector Key 自助**：员工在「个人中心」页生成 / 查看 / 吊销 `sk-connector-*` key。
2. **认领 agent bot**：员工在 Agent 卡片上认领 / 释放 agent bot。
3. **管理员分配**：系统管理员（founder/co_founder/ceo/cto）点击认领时可选择其他成员，把 bot 分配给成员；普通成员只能为自己认领。
4. **认领范围**：`manager` + `executor` + `intern` 可认领，`core_kernel` 不可认领。
5. **安全**：内部端点从签名上下文 `req.userContext.employeeId` 解析身份；代他人分配需管理员角色。

### 2.3 验收条件

- [ ] 员工可从「个人中心」页生成 Connector Key（明文仅一次返回），可复制；列表仅展示 `keyPrefix/clientId/name/isActive/lastSeenAt`；可吊销自己的 key（`isActive=false`）。
- [ ] 员工可在 Agent 卡片上认领 agent bot（排他、幂等）；释放仅限本人认领；他人认领的 bot 显示占用态。
- [ ] 管理员点击认领弹出成员选择，可把 bot 分配给任一成员；普通成员点击认领仅认领给自己；普通成员代他人分配后端拒绝（403）。
- [ ] 认领范围校验：`core_kernel`（`executive-lead` / `human-resources-manager`）拒绝认领，`manager/executor/intern` 放行。
- [ ] 内部端点全程从 `req.userContext` 取 `employeeId`，不接受 body 透传（除管理员代分配的目标 `employeeId`）。
- [ ] 相关单测通过；CONNECTOR 追溯表登记。

## 3. 技术方案摘要

- **`ConnectorClientService`**：新增 `listByEmployee(employeeId)`（脱敏列表）、`revoke(clientId, employeeId)`（仅本人，置 `isActive=false`）。
- **`ConnectorsInternalController`**（`@Controller('connectors')`，经 gateway `/api/connectors/*`）：
  - `POST /connectors/clients`（`{ name? }`）
  - `GET /connectors/clients`
  - `DELETE /connectors/clients/:clientId`
  - `GET /connectors/claims`（我的认领）
  - `POST /connectors/claims`（`{ agentBotId }`，认领范围校验）
  - `DELETE /connectors/claims/:agentBotId`
  - `GET /connectors/claims/all`（全部认领 + `claimableAgentIds`）
- **认领范围**：`role-tier.resolver.ts` 增加 `isClaimableRoleTier(roleCode) = resolveRoleTier(roleCode) !== 'core_kernel'`；claim 前解析 `agentBotId → Agent.roleId → AgentRole.code` 校验。
- **前端**：`connectorService.ts`；`Layout.tsx` 用户菜单新增「Connector Key」弹窗；`AgentCard.tsx` + `Agents.tsx` 认领交互。

### 影响范围

- **后端（seagull/agents）**：`connector-client.service.ts`、新增 `connectors-internal.controller.ts`、`role-tier.resolver.ts`、`connectors.module.ts`。
- **网关**：`gateway-proxy.service.ts` `resolveTarget` 增加 `/api/connectors`。
- **前端**：`connectorService.ts`、`Layout.tsx`、`AgentCard.tsx`、`Agents.tsx`、`App.tsx`（如有需要）。
- **数据库**：无新增集合。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-005_DEVELOPMENT.md) | 待落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：认领排他/离线不解除/长期绑定（D-033）沿用 REQ-002 语义；`core_kernel` 不可认领为本次新增约束。
- **风险**：职级双轨（旧 3 级 `Agent.tier` vs 4 级 `resolveRoleTier`），本次只消费 4 级判定，不迁移旧代码。
- **依赖**：REQ-002 的 `SeatClaimService` / `ConnectorClientService` 已就绪。
