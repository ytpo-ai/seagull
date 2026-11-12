# Requirement: AGENT_MG_REQ-003_PROJECT_FILTER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-003 |
| 所属 Feature | [Agent Management（Agent 管理）](../feature/AGENT_MG.md) |
| 所属 Plan | [AGENT_MG_PROJECT_FILTER_PLAN](../plan/AGENT_MG_PROJECT_FILTER_PLAN.md) |
| 需求管理 ID | |
| OpenCode Session | |
| 状态 | done |
| 创建日期 | 2026-11-12 |
| 最后更新 | 2026-11-12 |

## 2. 需求描述

### 2.1 背景

Agent 列表页原本有按「孵化项目（EI）」筛选的下拉框，EI 模块移除后该筛选框消失。当前已新增独立的 `Project` 实体并支持 Agent 分配，需要将项目筛选框重新加回，并基于新的 `Project` 实体进行筛选。

### 2.2 目标

在 Agent 管理页恢复项目筛选下拉框，数据源切换为新的 `Project` 实体，支持「全部项目 / 全局（无项目）/ 各项目」三个层级筛选。

### 2.3 验收条件

- [x] 页面顶部出现「项目」下拉框，选项包含「全部项目」「全局（无项目）」及所有项目。
- [x] 选择具体项目后，列表仅展示该项目下的 Agent。
- [x] 选择「全局（无项目）」后，列表仅展示 `projectId` 为空的全局 Agent。
- [x] 选择「全部项目」后，恢复展示所有 Agent。
- [x] 项目筛选与现有 tier 筛选可叠加使用，互不影响。

## 3. 技术方案摘要

1. `AgentListHeader.tsx` 新增项目筛选下拉框 props（`projectIdFilter` / `onProjectIdFilterChange` / `projects`）。
   - `__all__` → `undefined`（不过滤，全部项目）
   - `''` → 全局（无项目）
   - `project.id` → 指定项目
2. `Agents.tsx` 新增 `projectIdFilter` state，`useQuery('projects', projectService.getProjects)` 拉取项目列表。
3. `useAgentListData(projectIdFilter)` 将项目过滤透传到 `agentService.getAgents({ projectId })`。
4. 后端 `GET /agents?projectId=` 已支持：空字符串返回全局 agent，非空返回指定项目 agent。

### 影响范围

- **后端**：无。
- **前端**：`frontend/src/pages/Agents.tsx`、`frontend/src/components/agents/AgentListHeader.tsx`。
- **数据库**：无。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_MG_REQ-003_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|

## 5. 备注

复用 `useAgentListData` 与 `agentService.getAgents` 已有的 `projectId` 过滤能力，无需改动后端与数据层。
