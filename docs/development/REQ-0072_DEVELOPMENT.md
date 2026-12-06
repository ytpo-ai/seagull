# Development: REQ-0072_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0072 Rock 本地工作空间](../requirement/REQ-0072_ROCK_WORKSPACE.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-17 |
| 状态 | 已完成 |

## 2. 实现摘要

引入员工级本地工作空间，作为所有 Rock 任务的 cwd 与任务归档根：首次 onboarding 后自动初始化默认根目录 `~/Documents/SeagullWorkspace`，创建 `tasks/` + `projects/` 骨架，并提供 `resolveTaskPath` / `syncProjects`。云端新增 `GET /v1/connectors/gateway/projects` 端点，供 Rock 拉取员工可见项目列表同步 `projects/<projectId>/` 目录。

## 3. 代码改动点

### 后端（seagull agents app）

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.controller.ts` | 新增 `GET /v1/connectors/gateway/projects?employeeId=` |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | 注入 `InternalApiClient`，新增 `pollProjects` |
| `app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts` | 新增 `listProjects`；`callApi` 支持自定义签名 context（actorId=employeeId） |

### rock（workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-workspace/src/service.ts` | 新增 `WorkspaceService`：状态持久化、`initialize`/`ensureInitialized`/`resolveTaskPath`/`syncProjects`/`listProjects` |
| `packages/rock/rock-workspace/src/index.ts` | function 插件，`ctx.provide('rockWorkspace', service)` |
| `packages/rock/rock-workspace/src/types.ts` | `WorkspaceState` / `WorkspaceProject` |
| `packages/rock/rock-workspace/tests/workspace.spec.ts` | 6 条单测 |
| `packages/rock/rock-onboarding/src/index.ts` | `addKey` 成功后 `ensureWorkspace()` 自动初始化 |
| `packages/bundle/rock-app/cordis.patch.yml` | 挂载 `rock-workspace` |
| `packages/bundle/rock-app/package.json` | 新增 `@rock/rock-workspace` 依赖 |
| `tsconfig.base.json` / `tsconfig.host.json` | 注册新包路径与引用 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 复用根后端 `projects` 集合，经 `GET /projects` 透出 |

## 4. 验证结果

- [x] 单元测试通过（rock-workspace 6/6）
- [x] TypeCheck 通过（rock-workspace / rock-onboarding host）
- [x] 功能验证通过（`nest build agents` 编译通过）
- 验证说明：`pnpm exec vitest run packages/rock/rock-workspace/tests/workspace.spec.ts`；`pnpm exec tsc --noEmit -p ...`；`pnpm run build:agents`

## 5. 踩坑记录

- `~` 展开必须先于 `path.resolve`，否则 `~` 被当作字面目录。
- `resolveTaskPath` 需拒绝 `.`/`..` 与路径分隔符，防路径穿越。
- 单测不要在真实 home 目录 `mkdir`（沙箱 EPERM），统一用临时目录。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |
