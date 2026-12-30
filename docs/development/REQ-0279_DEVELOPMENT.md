# Development: REQ-0279_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0279_DEVELOPMENT |
| 关联 Requirement | [REQ-0279](../requirement/REQ-0279_BOT_CLAIM_UNBIND_ATTRIBUTES.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [AGENT_BOT_CLAIM_UNBIND_PLAN](../plan/AGENT_BOT_CLAIM_UNBIND_PLAN.md)（PLAN-0314） |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d39514078ffew6N6sg3DkwHg2r |
| 开发日期 | 2026-12-30 |
| 状态 | 已完成 |

## 2. 实现摘要

实现 agent bot「是否可认领 / 是否可解绑」两项语义与认领 / 解绑 / 交接规则：

- **数据模型**：`agent_bots` 新增 `claimable`（默认 `true`）与 `createdBy`；`seat_claims` 新增 `boundBy`（`creator` / `claim`，默认 `claim`）。存量数据缺省兜底，不改变既有行为。
- **认领门槛**：`claim()` 叠加 `claimable=false` 拦截（403）；internal 控制器 `assertClaimable` 与 `listClaimableAgentIds` 同步叠加 `claimable !== false`。
- **创建即绑定**：非管理员（role ∉ `founder/co_founder/ceo/cto`）创建 bot 时记录 `createdBy`，并自动调用 `SeatClaimService.claim(..., { boundBy: 'creator' })`；管理员创建不自动认领。
- **可解绑派生属性**：`SeatClaimInfo` 扩展 `boundBy / canUnbind / unbindBlockers`；`release()` 依次拦截 `creator-bound`、`has-session-history`（403）；`handoff()` 保持可用并将 `boundBy` 重置为 `claim`；`listAll()/listByEmployee()` 回填派生字段。
- **会话历史判定**：`hasSessionHistory(agentBotId)` 并行检查 `connector_sessions(agentId)`、`agent_sessions(ownerType='agent', ownerId)`、`llm_logs(agentBotId|agentId)`，匹配 id 覆盖公开 `id` 与 Mongo `_id`。
- **编辑权限**：`updateAgent()` 中 `claimable` 仅系统管理员可写，非管理员提交返回 403。
- **前端**：管理员在编辑弹窗可见「是否可认领」开关；「释放认领」对已认领者常显，`canUnbind=false` 时弹「不可解绑」提示框展示原因并提供「工作交接」入口；新增交接成员选择弹窗与 internal handoff 调用。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/agent.schema.ts` | 新增 `claimable`（default true）与 `createdBy`（index）字段 |
| `app/backend/apps/agents/src/schemas/seat-claim.schema.ts` | 新增 `boundBy`（enum `creator`/`claim`，default `claim`） |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.ts` | `SeatClaimInfo` 扩展；`claim()` 增加 `claimable` 门槛与 `boundBy` 选项；`release()` 增加 creator-bound / has-session-history 拦截；新增 `hasSessionHistory()`；`handoff()` 重置 `boundBy`；`listAll()/listByEmployee()` 回填 `canUnbind/unbindBlockers`；注入 `ConnectorSession/AgentSession/LlmLog` model |
| `app/backend/apps/agents/src/modules/connectors/connectors-internal.controller.ts` | `assertClaimable` / `listClaimableAgentIds` 叠加 `claimable !== false`；新增 `POST connectors/claims/:agentBotId/handoff`（from = 当前员工，管理员可传 `fromEmployeeId` 代交接） |
| `app/backend/apps/agents/src/modules/connectors/connectors.module.ts` | `MongooseModule.forFeature` 注册 `LlmLog` model |
| `app/backend/apps/agents/src/modules/agents/agent.controller.ts` | `createAgent()`/`updateAgent()` 读取 `req.userContext` 传入 `{ employeeId, role }` |
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | `createAgent()` 写 `createdBy`、非管理员自动 creator 绑定、`claimable` 仅管理员可写；`updateAgent()` 限制 `claimable` 仅管理员可写 |
| `app/backend/apps/agents/src/modules/agents/agent.module.ts` | 引入 `ConnectorsModule` 以注入 `SeatClaimService` |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.spec.ts` | 补充 claimable 门槛、creator 绑定、三类会话历史、交接、列表回填用例 |
| `app/backend/apps/agents/src/modules/connectors/connectors-internal.controller.spec.ts` | 补充 handoff、claimable 门槛与 claimableAgentIds 过滤用例 |
| `app/backend/apps/agents/src/modules/agents/agent.service.spec.ts` | 补充创建者自动绑定、管理员创建与 claimable 编辑权限用例；同步构造参数 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/connectorService.ts` | `SeatClaimInfo` 扩展 `boundBy/canUnbind/unbindBlockers`；新增 `handoff(agentBotId, toEmployeeId)` |
| `app/frontend/src/types/index.ts` | `Agent` 类型新增 `claimable?` / `createdBy?` |
| `app/frontend/src/components/agents/types.ts` | `EditAgentModalProps` 新增 `isAdmin?`；`AgentCardProps` 新增 `canUnbind/unbindBlockers/onHandoff` |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | 管理员可见「是否可认领」Switch，提交 `claimable` |
| `app/frontend/src/components/agents/AgentCard.tsx` | 接收 `canUnbind/unbindBlockers/onHandoff`，已认领时「释放认领」常显；`canUnbind=false` 时展示「工作交接」菜单项 |
| `app/frontend/src/pages/Agents.tsx` | 释放前按 `canUnbind` 分流：可解绑走原 ConfirmDialog，不可解绑弹提示框（原因文案 + 工作交接入口）；新增 handoff mutation 与成员选择弹窗；传递 `isAdmin` 与派生字段 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_bots.claimable` | `Boolean`，默认 `true`；`false` 禁止认领，仅管理员可在编辑弹窗修改 |
| `agent_bots.createdBy` | `String`（index）；创建者员工 id |
| `seat_claims.boundBy` | `'creator' \| 'claim'`，默认 `'claim'`；`creator` 表示创建者默认绑定，release 拦截，handoff 后重置为 `claim` |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过（构建通过；本次未起服务做端到端手工回归）
- 验证说明：
  - 后端单测：`npx jest apps/agents/src/modules/connectors/seat-claim/seat-claim.service.spec.ts apps/agents/src/modules/connectors/connectors-internal.controller.spec.ts apps/agents/src/modules/agents/agent.service.spec.ts --runInBand` → 3 suites / 57 tests 全绿。
  - 后端类型检查：`npx tsc --noEmit -p apps/agents/tsconfig.app.json` 通过。
  - 后端 ESLint：本次改动的后端文件 `npx eslint <files>` 通过。
  - 前端构建：`npm run build`（`tsc && vite build`）通过。

## 5. 踩坑记录

- **模块依赖**：`AgentService` 需注入 `SeatClaimService`。`ConnectorsModule` 已导出 `SeatClaimService`，且 `ConnectorsModule` 不依赖 `AgentModule`，因此 `AgentModule` 直接 import `ConnectorsModule` 无循环依赖；同时需在 `ConnectorsModule` 的 `forFeature` 补注册 `LlmLog` model。
- **Mock 同步**：`SeatClaimService` 构造参数新增 3 个 model、`AgentService` 新增 1 个依赖，相关单测构造与 `agentModel.findOne` mock 需同步补齐。
- **交接后归属**：`handoff()` 后 `boundBy` 需重置为 `claim`，否则新认领者仍会被 creator-bound 拦截、无法释放。
- **历史记录 id 匹配**：历史表可能存公开 `id` 或 Mongo `_id`，`hasSessionHistory` 通过 `findAgentByBotId` 解析并覆盖两者。

## 6. 关联 Fix

<!-- 开发完成后产生的修复记录 -->

- 无
