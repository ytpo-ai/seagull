# Plan: Agent Bot「是否可认领 / 是否可解绑」

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0314 |
| 所属 Feature | [CONNECTOR（认领模型 D-033）](../feature/CONNECTOR.md)（涉及 [AGENT_BOT 管理页](../feature/AGENT_BOT.md)） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-f4e096ef-3b81-47fd-8c04-aa7b2e216694 |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-12-30 |

## 2. 背景

当前 agent bot 的认领（claim）仅由角色职级 `isClaimableRoleTier()` 决定（core_kernel / 专属助理不可认领），缺少**按单个 bot 的「是否可认领」开关**；认领后的「释放认领」（解绑）也**无任何约束**（直接删除 `seat_claims` 记录），未考虑：

1. 非管理账户创建的 bot 应默认由创建者认领且不可解除；
2. 已产生会话历史的 bot 解绑会造成历史归属丢失，只能走工作交接。

需要给 bot 增加「是否可认领」「是否可解绑」两个语义，并补齐对应的认领 / 解绑 / 交接规则。

## 3. 目标

- 新增「是否可认领」属性：`claimable=false` 时禁止认领，仅管理页可编辑。
- 非管理账户创建的 bot 默认认领给创建者，且该认领**不可释放（解绑）**。
- 认领的 bot 一旦产生会话历史即「不可解绑」，只能工作交接。
- 「是否可解绑」为**派生属性**（不落库），解绑按钮常显、不可解绑时弹框提示原因并引导交接。

## 4. 执行步骤

1. [ ] 后端数据模型：`agent_bots` 增 `claimable`/`createdBy`；`seat_claims` 增 `boundBy`。
2. [ ] 认领/解绑/交接规则：`claim()` 叠加 `claimable` 门槛；`release()` 叠加 `boundBy=creator` 与 `hasSessionHistory` 门槛；`handoff()` 保持可用；新增 `hasSessionHistory()` helper。
3. [ ] 创建/编辑：`createAgent()` 记录 `createdBy` 且非管理员自动落 creator 绑定 claim；`updateAgent()` 限制 `claimable` 仅管理员可写。
4. [ ] 接口：`claims/all` 每个 claim 返回 `boundBy/canUnbind/unbindBlockers`；internal 控制器新增 `handoff` 端点。
5. [ ] 前端：管理页（`EditAgentModal`）增「是否可认领」开关（仅管理员）；`Agents.tsx` 解绑按钮弹框提示 + 工作交接入口。
6. [ ] 测试与文档：更新 `seat-claim`/`connectors-internal` 单测；更新 `CONNECTOR.md` 追溯表与产品文档核对。

## 5. 文件级实施指导

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/agent.schema.ts` | `Agent` 类新增 `claimable`、`createdBy` 两个字段（带 `@Prop`） | `claimable?: boolean`（`@Prop({ type: Boolean, default: true })`）；`createdBy?: string`（`@Prop({ type: String, index: true })`） | schema 可正常编译；新字段可持久化 |
| `app/backend/apps/agents/src/schemas/seat-claim.schema.ts` | `SeatClaim` 类新增 `boundBy` | `boundBy?: 'creator' \| 'claim'`（`@Prop({ enum: ['creator','claim'], default: 'claim' })`） | 默认值 `claim`，可写 `creator` |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.ts` | ① `SeatClaimInfo` 增 `boundBy/canUnbind/unbindBlockers`；② `claim()` 增加 `assertBotClaimable`；③ `release()` 增 `boundBy==='creator'` 与 `hasSessionHistory` 两道拦截；④ 新增 `hasSessionHistory(agentBotId)`；⑤ `listAll()/listByEmployee()` 批量回填 `canUnbind` | `claim()` 新抛 `ForbiddenException('Bot is not claimable')`；`release()` 新抛两类 `ForbiddenException`（`creator-bound` / `has-session-history`）；`SeatClaimInfo` 返回 `{ boundBy, canUnbind, unbindBlockers: Array<'creator-bound'\|'has-session-history'> }` | 单测覆盖认领门槛、两类解绑拦截、交接放行 |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.controller.ts`（v1） | 无需新增端点（`handoff` 已存在）；确认 claims 列表透出 `canUnbind` | `GET /v1/connectors/claims?employeeId=` 返回含新字段 | v1 契约向后兼容 |
| `app/backend/apps/agents/src/modules/connectors/connectors-internal.controller.ts` | ① `claim()` 调 `assertBotClaimable`；② 新增 `POST connectors/claims/:agentBotId/handoff`（internal，取 `req.userContext` 当前员工作为 from）；③ `listClaimableAgentIds()` 叠加 `claimable !== false` | handoff body `{ toEmployeeId }`（from = 当前用户）；admin 可代交接时另传 from | 前端可经 internal 调用 handoff；claimable=false 的 bot 不在 claimableAgentIds |
| `app/backend/apps/agents/src/modules/agents/agent.controller.ts` | `createAgent()`/`updateAgent()` 增加 `@Req()`，读取 `req.userContext`（`employeeId`/`role`）传给 service | `createAgent(body, { employeeId, role })`；`updateAgent(id, body, { role })` | 创建/编辑能取到操作者身份 |
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | `createAgent()` 写入 `createdBy`；非管理员（role ∉ founder/co_founder/ceo/cto）创建后调用 `SeatClaimService.claim(..., { boundBy:'creator' })`；`updateAgent()` 非管理员提交 `claimable` 时拒绝/忽略 | 管理员角色集合复用 `['founder','co_founder','ceo','cto']` | 非管理员创建后自动生成 creator claim；管理员创建不自动认领 |
| `app/backend/apps/agents/src/modules/agents/agent.module.ts` / `connectors.module.ts` | 处理 `AgentService`（或 controller）注入 `SeatClaimService` 的模块依赖，避免循环依赖；确保 `SeatClaimService` 可访问 `ConnectorSession/AgentSession/LlmLog` 三个 model | 若循环依赖，改为在 controller 层编排 auto-claim | 应用可启动、依赖注入成功 |
| `app/frontend/src/services/connectorService.ts` | `SeatClaimInfo` 增 `boundBy/canUnbind/unbindBlockers`；新增 `handoff(agentBotId, toEmployeeId)` | `handoff(payload): Promise<SeatClaimInfo>` 调 `POST /connectors/claims/:id/handoff` | 前端可读不可解绑原因、可发起交接 |
| `app/frontend/src/pages/Agents.tsx` | `claimState==='mine'` 的「释放认领」点击改为：`canUnbind===false` 时弹「不可解绑」提示框（展示原因 + 工作交接按钮），`true` 时才走原 ConfirmDialog；新增认领交接成员选择弹窗（复用 `claimAssignAgent` 结构） | 不可解绑原因文案：`creator-bound`→「该 Bot 由你创建，默认绑定，不可解除认领」；`has-session-history`→「该 Bot 已有会话历史，不可解绑，请使用工作交接」 | 解绑按钮常显；被拦截时弹框并给出交接入口 |
| `app/frontend/src/components/agents/AgentCard.tsx` | 「释放认领」按钮对 `claimState==='mine'` 常显（现状已是）；接收 `canUnbind`/`unbindBlockers`，点击回传由页面判断 | 无结构变更，新增可选 props | 卡片渲染正确 |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | 新增「是否可认领」Switch，仅 `isAdmin` 显示/可编辑 | 提交 `updates.claimable: boolean` | 管理员可改、非管理员不可见 |
| `app/frontend/src/components/agents/types.ts` / `app/frontend/src/types`（Agent 类型） | `Agent` 增 `claimable?`/`createdBy?`；`AgentCardProps` 增 `canUnbind/unbindBlockers/onHandoff` 等 | — | 类型编译通过 |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.spec.ts`、`connectors-internal.controller.spec.ts` | 补充认领门槛、解绑拦截（creator/session）、交接用例 | — | 新用例全绿 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0279 | Bot 是否可认领/是否可解绑（数据模型 + 认领/解绑/交接规则 + 管理页与前端交互） | [链接](../requirement/REQ-0279_BOT_CLAIM_UNBIND_ATTRIBUTES.md) | draft |

## 7. 关键影响点

- **后端**：`seat-claim.service`、`agent.service`、两个 controller、两个 schema。
- **前端**：`Agents.tsx`、`AgentCard.tsx`、`EditAgentModal.tsx`、`connectorService.ts`、类型定义。
- **数据库**：`agent_bots` 加 2 字段；`seat_claims` 加 1 字段（均向后兼容，无迁移脚本，缺省值兜底）。
- **API**：`claims/all` 响应扩展；新增 internal `handoff` 端点；`createAgent/updateAgent` 权限收紧。
- **文档**：`CONNECTOR.md` 追溯表；`docs/product/CONNECTOR_CLIENT_AND_GATEWAY.md` / `DECISIONS.md` 核对是否需要补充两属性说明。

## 8. 风险与依赖

- **跨模块依赖**：`AgentService` 注入 `SeatClaimService` 可能引入 `agents ↔ connectors` 循环依赖，需在 controller 层编排或拆分 service 解决。
- **会话历史判定**：需同时查 `connector_sessions`（`agentId`）、`agent_sessions`（`ownerType=agent`+`ownerId`）、`llm_logs`（`agentBotId`/`agentId`）；id 匹配需覆盖 `id` 与 `_id`（参考 `findAgentByBotId` 的 `$or` 模式），必要时为高频 count 补索引。
- **存量数据**：历史 bot 无 `claimable`（视作 true）、无 `createdBy`、历史 claim 无 `boundBy`（视作 claim），不改变既有行为。
- **「管理账户」口径**：复用 `['founder','co_founder','ceo','cto']`（与 `Agents.tsx` / `connectors-internal.controller.ts` 一致）。

## 9. 备注

- 「是否可解绑」为派生属性，不单独落库；其不可解绑的两类原因（创建者绑定 / 已有会话历史）由服务层实时计算返回。
