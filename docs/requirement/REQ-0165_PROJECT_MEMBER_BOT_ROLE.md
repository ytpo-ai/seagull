# Requirement: REQ-0165_PROJECT_MEMBER_BOT_ROLE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0165 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（项目管理 + 认领绑定） |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

bot key（`sk-agent-*`）授权的场景 2 需要「bot → 项目 → 角色」的数据基础。当前：

- `project` 只有 `adminIds[]`（员工管理员），无「项目成员」概念；
- `agent.projectId` 单值但**无独占语义**（空=全局，可被随意设置），无项目内角色；
- `SeatClaim` 认领/绑定校验**无项目成员约束**，任何员工可认领任何 bot。

### 2.2 目标

1. 项目可添加**成员**（`project.memberIds[]`），`adminIds` 作为成员里的管理员子集。
2. 项目可添加 **bot** 并设置 **管理 / 非管理** 角色（`agent.projectRole: 'manager' | 'member'`）。
3. bot 项目**独占**：设了项目就不再全局共享，也不可再设置给其他项目（除非显式解绑）。
4. **绑定约束**：属于项目 P 的 bot，只能被 P 的成员认领/绑定，非项目成员不可。

### 2.3 验收条件

- [ ] `project` 新增 `memberIds`，且 `adminIds ⊆ memberIds`（或至少语义明确为成员内管理员）。
- [ ] `agent` 新增 `projectRole`（管理/非管理），创建/编辑可设置。
- [ ] `agent.projectId` 独占：设项目后不再全局共享、不可再分配给其他项目。
- [ ] 认领/绑定（SeatClaim / Rock 绑定）时校验员工 ∈ 项目成员，非成员拒绝。
- [ ] 项目页可添加成员、添加 bot、设置角色。

## 3. 技术方案摘要

- `project.schema.ts`：新增 `memberIds: string[]`（员工 ID），保留 `adminIds`（成员内管理员）。
- `agent.schema.ts`：新增 `projectRole?: 'manager' | 'member'`；`projectId` 语义收紧为独占。
- `seat-claim.service.ts` / Rock 绑定：认领/绑定前校验 `employeeId ∈ project.memberIds`。
- 前端项目页：成员管理 + bot 管理（含角色设置）。

### 影响范围

- **后端**：`project.schema`、`projects.service`、`agent.schema`、`seat-claim.service`、Rock 绑定逻辑。
- **前端**：项目管理页（成员 / bot / 角色）。
- **数据库**：`projects`（memberIds）、`agents`（projectRole）。
- **API**：项目成员/bot 管理接口。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0165_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 与 REQ-0168 的工具执行授权（agentId → project + role）强耦合：本需求先落地数据模型，授权判定消费 `projectRole`。
- 解绑/再分配时历史任务与认领关系如何处理，需在本需求开发时明确（建议：解绑时清理/交接认领关系）。
