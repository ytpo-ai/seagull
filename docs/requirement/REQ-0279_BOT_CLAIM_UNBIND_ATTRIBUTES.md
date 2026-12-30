# Requirement: REQ-0279_BOT_CLAIM_UNBIND_ATTRIBUTES

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0279 |
| 所属 Feature | [CONNECTOR（认领模型 D-033）](../feature/CONNECTOR.md)（涉及 [AGENT_BOT 管理页](../feature/AGENT_BOT.md)） |
| 所属 Plan | [AGENT_BOT_CLAIM_UNBIND_PLAN](../plan/AGENT_BOT_CLAIM_UNBIND_PLAN.md)（PLAN-0314） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-f4e096ef-3b81-47fd-8c04-aa7b2e216694 |
| 状态 | draft |
| 创建日期 | 2026-12-30 |
| 最后更新 | 2026-12-30 |

## 2. 需求描述

### 2.1 背景

现有认领模型（`seat_claims`，D-033）只有「排他认领 / 释放 / 交接」三个动作，认领门槛仅按角色职级判定；「释放认领」（解绑）无任何约束。需要补充 bot 级「是否可认领」「是否可解绑」语义，并补齐创建即认领、解绑拦截、交接放行等规则。

### 2.2 目标

1. bot 增加「是否可认领」属性：仅 `true` 可被认领，仅管理页可编辑。
2. 非管理账户创建的 bot 默认认领给创建者，且该认领不可解除（释放）。
3. 认领的 bot 一旦有会话历史即「不可解绑」，只能工作交接。
4. 「是否可解绑」为派生属性：解绑按钮常显，不可解绑时弹框提示原因并引导交接。

### 2.3 验收条件

- [ ] `agent_bots` 支持 `claimable`（默认 true）与 `createdBy`；`seat_claims` 支持 `boundBy`（默认 `claim`）。
- [ ] `claimable=false` 的 bot 无法被认领（后端 403，且前端不展示认领入口）。
- [ ] 非管理员创建 bot 后，自动生成一条 `boundBy='creator'` 的认领记录（归属创建者）；该记录无法 release。
- [ ] 已产生会话历史（`connector_sessions` / `agent_sessions` / `llm_logs` 任一存在）的认领 bot，release 返回 403 且提示「需工作交接」。
- [ ] 认领 bot 可经 internal `handoff` 端点交接给其他成员（含 creator 绑定）。
- [ ] `claims/all` 每个 claim 返回 `boundBy/canUnbind/unbindBlockers`。
- [ ] 前端：管理页（编辑弹窗）仅管理员可见「是否可认领」开关；解绑按钮常显，被拦截时弹框展示原因并给出「工作交接」入口。
- [ ] 后端单测覆盖上述规则；`lint/typecheck` 通过。

## 3. 技术方案摘要

- 数据模型：`agent_bots` 增 `claimable`（默认 true）、`createdBy`；`seat_claims` 增 `boundBy`（`creator`/`claim`）。
- `release()`：先校验 `boundBy==='creator'` → 403；再校验 `hasSessionHistory(botId)` → 403；否则删除。
- `hasSessionHistory(botId)`：`connector_sessions(agentId)` + `agent_sessions(ownerType='agent', ownerId)` + `llm_logs(agentBotId|agentId)` 任一存在即 true；id 匹配覆盖 `id`/`_id`。
- 创建：`createAgent()` 记录 `createdBy`；非管理员自动落 creator 绑定；`updateAgent()` 的 `claimable` 仅管理员可写。
- 前端：解绑按钮常显，`canUnbind=false` 时弹「不可解绑」提示框（原因 + 工作交接入口）。

详见 plan 的「文件级实施指导」章节。

### 影响范围

- **后端**：`seat-claim.service`、`agent.service`、`connectors-internal.controller`、`agent.controller`、两个 schema。
- **前端**：`Agents.tsx`、`AgentCard.tsx`、`EditAgentModal.tsx`、`connectorService.ts`、类型定义。
- **数据库**：`agent_bots` 加 `claimable`/`createdBy`；`seat_claims` 加 `boundBy`（无迁移脚本，缺省兜底）。
- **API**：`claims/all` 响应扩展；新增 internal `handoff` 端点；创建/编辑权限收紧。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0279_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 「是否可解绑」为派生属性，不单独落库，不可解绑原因由服务层实时计算。
- 跨模块依赖（`AgentService` ↔ `SeatClaimService`）需在实现时规避循环依赖。
