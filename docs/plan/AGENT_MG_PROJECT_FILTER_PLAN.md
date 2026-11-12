# Plan: AGENT_MG_PROJECT_FILTER_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [Agent Management（Agent 管理）](../feature/AGENT_MG.md) |
| 需求管理 ID | |
| 所属项目 | |
| OpenCode Session | |
| 状态 | done |
| 优先级 | medium |
| 创建日期 | 2026-11-12 |

## 2. 背景

Agent 列表页历史上曾有按「孵化项目（EI）」筛选 Agent 的下拉框（commit `9b2d558`）。随后 EI 模块整体移除（commit `5abf242`），该筛选框连同 `incubationProjectService` 一并被删除。此后项目管理功能被重新定义（commit `b3bdbc2`），新增了独立的 `Project` 实体（`/projects`），并支持将 Agent 分配到项目（写入 `agent.projectId`）。

当前 `Agent.projectId` 字段、`agentService.getAgents({ projectId })` 过滤、`useAgentListData(projectIdFilter)` 及后端 `GET /agents?projectId=` 均已就绪，但页面层缺失项目筛选框。本次需将项目筛选框重新加回，并将数据源从已删除的 EI 孵化项目切换为新的 `Project` 实体。

## 3. 目标

在 Agent 管理页恢复项目筛选下拉框，基于新的 `Project` 实体（`projectService.getProjects()`）列出项目，支持按项目、全局（无项目）、全部项目三个层级筛选 Agent。

## 4. 执行步骤

1. [x] 在 `AgentListHeader.tsx` 新增 `projectIdFilter` / `onProjectIdFilterChange` / `projects` props，渲染项目筛选下拉框（全部项目 / 全局（无项目） / 各项目）。
2. [x] 在 `Agents.tsx` 新增 `projectIdFilter` state，用 `useQuery('projects', projectService.getProjects)` 拉取项目列表。
3. [x] 将 `projectIdFilter` 传入 `useAgentListData(projectIdFilter)`，实现服务端按项目过滤。
4. [x] 将筛选相关 props 传给 `AgentListHeader`。
5. [x] 完成类型检查并更新文档追溯。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-003 | Agent 列表按新 Project 实体筛选 | [AGENT_MG_REQ-003_PROJECT_FILTER](../requirement/AGENT_MG_REQ-003_PROJECT_FILTER.md) | done |

## 6. 关键影响点

- **后端**：无（`GET /agents?projectId=` 已支持）。
- **前端**：`frontend/src/pages/Agents.tsx`、`frontend/src/components/agents/AgentListHeader.tsx`。
- **数据库**：无。
- **API**：无。
- **文档**：`docs/plan`、`docs/requirement`、`docs/feature`。

## 7. 风险与依赖

- 项目列表查询 key 复用 `projects`（与 `ProjectList.tsx` 一致），同一缓存，无冲突。
- 项目筛选为服务端过滤，tier 筛选为客户端过滤，二者叠加使用不冲突。

## 8. 备注

本次为前端列表筛选数据源迁移，不涉及接口契约与数据模型变更。
