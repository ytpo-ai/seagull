# Requirement: REQ-0080_PROJECT_SLUG_WORKSPACE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0080 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_PROJECT_WORKSPACE_PLAN](../plan/ROCK_PROJECT_WORKSPACE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-review |
| 创建日期 | 2026-11-18 |
| 最后更新 | 2026-11-18 |

## 2. 需求描述

### 2.1 背景

Rock 已按 `projectId` 区分任务归档目录（`tasks/` vs `projects/<projectId>/tasks/`），但**任务会话的工作目录（cwd）仍对所有任务统一为 workspace root**，且会话未挂到 DSH 工作区，导致所有 rock 任务会话都落在「未分组」。需要让任务执行根据是否属于某个 seagull project 落到「默认工作区 / 项目工作区」，并用可读的 `slug`（而非 ObjectId）作为项目目录名。

### 2.2 目标

1. seagull `Project` 定义增加 `slug` 字段（`name` 自动生成 + 手动覆盖，稀疏唯一索引）。
2. 把 `slug` 从 `/projects` 端点 → agents 网关 → rock 透传。
3. rock 用 `slug` 作为项目目录名：`syncProjects` 建 `projects/<slug>/tasks/`；`resolveTaskPath`/`resolveProjectDir` 按 `id → slug` 解析（回退 `projectId`）。
4. `launchSession` 按 `task.projectId` 区分会话 cwd（无 → root；有 → `projects/<slug>/`），并把会话挂到对应 DSH 工作区。
5. 归档 header 的 `cwd` 同步为实际会话 cwd。

### 2.3 验收条件

- [ ] `Project` schema 含 `slug` 字段（稀疏唯一索引）
- [ ] `createProject` 未传 slug 时从 name 自动生成；slugify 为空时留空；手动 slug 可覆盖
- [ ] `GET /projects` 与 `GET /v1/connectors/gateway/projects` 响应包含 `slug`
- [ ] rock `syncProjects` 用 `slug` 建 `projects/<slug>/tasks/` 目录并维护 `id → slug` 映射
- [ ] `resolveTaskPath` / `resolveProjectDir` 用 slug 作为目录名（无 slug 回退 projectId）
- [ ] `launchSession` 按 projectId 区分 cwd，会话创建后挂到对应 DSH 工作区
- [ ] 归档 header `cwd` 反映实际会话 cwd
- [ ] 后端 projects 单测 + rock rock-workspace / rock-tasks 单测通过

## 3. 技术方案摘要

详见 [ROCK_PROJECT_WORKSPACE_PLAN](../plan/ROCK_PROJECT_WORKSPACE_PLAN.md) §4。

### 影响范围

- **后端（seagull 根后端）**：`shared/schemas/project.schema.ts`、`modules/projects/dto/project.dto.ts`、`modules/projects/projects.service.ts`
- **后端（agents 网关）**：`modules/tools/internal-api-client.service.ts`、`modules/connectors/gateway/connector-gateway.service.ts`
- **rock**：`packages/rock/rock-workspace`（types/service/tests）、`packages/rock/rock-tasks`（index/work-records/tests）
- **数据库**：`projects` 集合新增 `slug` 字段
- **API**：`GET /projects`、`GET /v1/connectors/gateway/projects` 增加 `slug` 字段

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0080_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 存量项目无 slug：rock 回退 ObjectId 目录名；不做存量迁移（用户已确认）。
- slug 变更会使历史归档目录「漂移」，本期接受该风险。
- 中文名 slugify 为空时需手动提供 slug，否则回退 ObjectId。
