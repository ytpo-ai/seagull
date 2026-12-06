# Development: REQ-0080_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0080 项目 slug + 会话落项目工作区](../requirement/REQ-0080_PROJECT_SLUG_WORKSPACE.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_PROJECT_WORKSPACE_PLAN](../plan/ROCK_PROJECT_WORKSPACE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-18 |
| 状态 | 已完成 |

## 2. 实现摘要

给 seagull `Project` 增加 `slug` 字段（`name` 自动生成 + 手动覆盖），并经 `/projects` → agents 网关 → rock 透传；rock 用 `slug` 作为项目目录名，`launchSession` 按 `task.projectId` 区分会话 cwd（无项目 → workspace root，有项目 → `projects/<slug>/`），并在会话创建后 `workspaceRegistry.create + attachSession` 挂到对应 DSH 工作区，消除任务会话「未分组」。

## 3. 代码改动点

### 后端（seagull 根后端）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/shared/schemas/project.schema.ts` | 新增 `slug` 字段 + 稀疏唯一索引 |
| `app/backend/src/modules/projects/dto/project.dto.ts` | `CreateProjectDto` / `UpdateProjectDto` 增加可选 `slug` |
| `app/backend/src/modules/projects/projects.service.ts` | 新增 `slugifyName`；create 自动生成/校验唯一；update 支持设置/清空 slug；`toProjectResponse` 透出 slug |
| `app/backend/src/modules/projects/slugify.spec.ts` | 新增 4 条单测（小写/连字符/下划线/空结果/去首尾） |

### 后端（agents 网关）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts` | `listProjects` 返回类型透传 `slug` |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `pollProjects` 返回 `{ id, name, slug }` |

### rock（workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-workspace/src/types.ts` | `WorkspaceProject` 增加 `slug?: string` |
| `packages/rock/rock-workspace/src/service.ts` | `resolveTaskPath` 用 slug 作目录名；新增 `resolveProjectDir`；`syncProjects` 建 `projects/<slug>/tasks/` 并维护 id→slug 映射；`isProjects` 允许 slug |
| `packages/rock/rock-workspace/tests/workspace.spec.ts` | 新增 slug 目录名 + `resolveProjectDir` 单测 |
| `packages/rock/rock-tasks/src/index.ts` | `launchSession` 按 projectId 定 cwd + `attachToWorkspace`；新增 `syncProjects`（启动 + 60s 定时）；`openTask` 传入实际 cwd |
| `packages/rock/rock-tasks/src/work-records.ts` | `openTask` 接受 `cwd` 参数并写入归档 header |
| `packages/rock/rock-tasks/tests/work-records.spec.ts` | 新增 header cwd 单测 + 修正既有测试的 `noUncheckedIndexedAccess` 类型错误 |

### 数据库 / API

| 变更 | 说明 |
|------|------|
| `projects` 集合 | 新增 `slug` 字段（稀疏唯一索引，存量项目无需迁移） |
| `GET /projects`、`GET /v1/connectors/gateway/projects` | 响应增加 `slug`（非破坏性） |

## 4. 验证结果

- [x] 后端 `pnpm run build:legacy`、`pnpm run build:agents` 通过
- [x] 后端 `slugify.spec.ts` 4/4 通过
- [x] rock 单测 18/18 通过（workspace 8 + work-records 10）
- [x] rock typecheck：本次改动文件干净；整体仍有 2 处**非本次改动**的既有失败（`rock-bot-manager.spec.ts`、`ui-sidebar` 测试）

## 5. 踩坑记录

- `slugifyName` 需要显式折叠连续 `-`（`/-{2,}/g`），否则 `a--b` 不会被折叠。
- rock typecheck 的 aggregate 检查会带上仓库中其他未提交 REQ 的测试，需区分「本次改动失败」与「既有失败」。
- `rock-tasks/src/work-records.ts` / `tests/work-records.spec.ts` 与 REQ-0077 未提交改动交织，commit 时需精确 `git add` 本次相关文件。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |
