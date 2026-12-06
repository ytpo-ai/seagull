# Requirement: REQ-0072 Rock 本地工作空间

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0072 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-review |
| 创建日期 | 2026-11-17 |
| 最后更新 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

Rock 目前没有本地工作空间概念：onboarding 只存 connector key，任务会话无显式 cwd，任务归档无处落地。需要引入一个员工级工作空间，作为所有 Rock 任务的 cwd 与归档根。

### 2.2 目标

1. onboarding 首次运行时选择/确认本地工作空间目录（默认 `~/Documents/SeagullWorkspace`，参考 DSH `initializeDefault` 首用工作区）。
2. 持久化工作空间路径（`.rock/workspace.json`），并初始化目录骨架 `tasks/` + `projects/`。
3. 提供 `ctx.rockWorkspace` 服务：`rootPath`、`ensureDirs`、`syncProjects`、`resolveTaskPath(taskId, projectId)`。
4. 项目目录 `projects/<projectId>/` 与 Seagull 项目列表同步（新增云端 projects 端点）。

### 2.3 验收条件

- [ ] onboarding 增加工作空间选择步骤，选择后持久化到 `.rock/workspace.json`
- [ ] 工作空间初始化 `tasks/`、`projects/` 目录
- [ ] 云端 `GET /v1/connectors/gateway/projects?employeeId=` 返回员工可见项目列表
- [ ] `syncProjects` 能按 projectId 创建/清理 `projects/<projectId>/tasks/` 目录
- [ ] `resolveTaskPath` 按有无 projectId 返回 `tasks/<taskId>.jsonl` 或 `projects/<projectId>/tasks/<taskId>.jsonl`

## 3. 技术方案摘要

- 新增 `@rock/rock-workspace` 包（`packages/rock/rock-workspace`）：`WorkspaceService` 读写 `.rock/workspace.json`，暴露 Remote/Host 服务 `ctx.rockWorkspace`。
- `rock-onboarding` 增加第二步：connector key 之后选择工作空间目录，调用 `ctx.rockWorkspace.initialize(path)`。
- 云端：seagull agents app 的 `ConnectorGatewayController` 新增 `GET /v1/connectors/gateway/projects`，`ConnectorGatewayService` 复用 `getAccessibleProjectIds` 逻辑返回项目列表（`id`/`name`）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/gateway/`（新增 projects 端点）
- **rock**：新增 `packages/rock/rock-workspace`；改动 `packages/rock/rock-onboarding`
- **数据库**：无（复用 `projects` 集合）
- **API**：新增 `GET /v1/connectors/gateway/projects?employeeId=`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0072_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 工作空间路径一旦初始化即持久化；重复启动不再次询问，可后续在设置中改。
- 项目目录名用 projectId（安全化），`projects/` 端点同时下发 `id → name` 映射供 UI 显示。
