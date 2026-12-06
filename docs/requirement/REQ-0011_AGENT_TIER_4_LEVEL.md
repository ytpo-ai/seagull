# Requirement: REQ-0011_AGENT_TIER_4_LEVEL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-007 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN](../plan/EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |

## 2. 需求描述

### 2.1 背景

Agent 层级仍为旧 3 级（`leadership/operations/temporary`），产品定义（D-005/D-007/D-032）为 4 级 `core_kernel/manager/executor/intern`，且旧映射归属相反（专属助理→leadership、HR→operations）。

### 2.2 目标

前后端一起将 **Agent tier** 迁移到 4 级能力模型；员工 tier 本次不动。

### 2.3 验收条件

- [ ] `Agent.tier` 枚举为 `core_kernel/manager/executor/intern`。
- [ ] roleCode→tier 映射按 D-007：executive-lead / human-resources-manager → core_kernel；product-manager / technical-architect → manager；其余（含 human-exclusive-assistant）→ executor。
- [ ] 委托方向按 D-032（向下逐级、可越级、同级不互派）。
- [ ] 迁移脚本按 roleCode 重算历史 `agents.tier`（不沿用旧值）。
- [ ] 前端筛选/徽章/表单统一 4 级。

## 3. 技术方案摘要

- 拆分 `src/shared/role-tier.ts`：Agent 侧迁 4 级（`core_kernel/manager/executor/intern`）+ D-007 映射 + D-032 委托方向；Employee 侧 tier 保持 3 级不变（隔离类型）。
- `agent.schema.ts` 的 `AGENT_ROLE_TIERS` 与 `tier` 字段改 4 级；`agent-role.schema.ts` 同步。
- 消费方：`agent.service.ts`、`agent-role.service.ts`、`agent.controller.ts`、`llm-proxy`、`tool-execution`、`connector-session` 等 20 处引用统一改用新类型。
- 迁移脚本 `scripts/migrate/agent-tier-4-level.ts`：按 roleCode 映射回填。
- 前端：`services/agentService.ts` 的 `AgentTier`、`components/agents/constants.ts`、`AgentListHeader`、Create/Edit 表单、`EmployeeManagement`（仅读，不影响其员工 tier 逻辑）。

### 影响范围

- **后端**：`src/shared/role-tier.ts`、`apps/agents`（agent/role schema、service、controller、llm-proxy、tool-execution、connectors）、`scripts/seed/role.ts`、迁移脚本。
- **前端**：`services/agentService.ts`、`components/agents/*`、`pages/Agents.tsx`、`pages/AgentDetail.tsx`。
- **数据库**：`agents.tier`、`agent_roles.tier` 值迁移。
- **API**：`tier` 字段枚举变化（4 级）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0011_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `Employee.tier`（3 级）与 `EmployeeRole` 本次不迁移（D-037 独立任务）。
- 迁移脚本必须按 roleCode 重算，不能按旧 tier 值直映射（旧值语义已错）。
