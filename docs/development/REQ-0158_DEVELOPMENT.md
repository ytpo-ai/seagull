# Development: REQ-0158_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0158_DEVELOPMENT |
| 关联 Requirement | [REQ-0158 任务归档目录 tasks → .tasks + 启动迁移](../requirement/REQ-0158_ROCK_TASK_ARCHIVE_DOT_TASKS.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_CLIENT_OPTIMIZATION_PLAN](../plan/ROCK_CLIENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-b52e7e16-41ab-47c6-8699-55458888d747 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

将 Rock 本地任务归档目录由显式 `tasks/` 改为隐藏目录 `.tasks/`，统一本地状态目录风格。改动覆盖 `rock-workspace`（骨架创建 + 路径解析）与 `rock-tasks`（归档扫描）。为保留历史归档，`WorkspaceService` 在**构造时**（已初始化工作区）与 **`initialize()`**（重指向/首次初始化）时幂等迁移旧 `tasks/` → `.tasks/`：仅当旧目录存在且目标 `.tasks/` 不存在时才 `renameSync`，避免覆盖已有数据。

## 3. 代码改动点

### 后端（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-workspace/src/service.ts` | 导入 `existsSync/readdirSync/renameSync`；`initialize`/`resolveTaskPath`/`projectDir`/`setProjectDir`/`syncProjects` 的目录片段 `tasks` → `.tasks`；新增 `migrateLegacyTasks()`（全局 + `projects/<name>/tasks`）与 `migrateTasksDir()` 幂等迁移；`initialize()` 先迁移再建 `.tasks` 骨架 |
| `packages/rock/rock-workspace/src/index.ts` | JSDoc 目录名同步 |
| `packages/rock/rock-workspace/README.md` | 归档骨架路径说明同步为 `.tasks`，补充迁移行为 |
| `packages/rock/rock-tasks/src/work-records.ts` | `scanTaskFiles` 扫描 `.tasks` 与 `projects/<projectId>/.tasks`；JSDoc 同步 |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-workspace/tests/workspace.spec.ts` | 8 处断言路径改为 `.tasks`；新增「迁移旧 tasks/ 目录」单测（模拟旧命名持久化工作区，校验全局 + 项目级迁移与不覆盖） |
| `packages/rock/rock-tasks/tests/work-records.spec.ts` | 6 处路径改为 `.tasks`；测试描述同步 |

### 数据库 / Schema

无改动（本地文件系统路径）。

## 4. 验证结果

- [x] 单元测试通过：`rock-workspace`（12）+ `rock-tasks`（10）= 22 例
- [x] TypeCheck 通过：`rock-workspace`、`rock-tasks`（host 面）
- [x] Typert 产物不受影响（无 Remote 变更）
- 验证说明：迁移逻辑以单测覆盖（含目标已存在跳过），未做端到端 boot 验证。

## 5. 踩坑记录

- `initialize()` 若先 `mkdirSync('.tasks')` 再迁移，会导致目标 `.tasks` 已存在而跳过 `renameSync`，把历史数据遗留在 `tasks/`；改为「先迁移、后建骨架」。
- 迁移需幂等：仅 `existsSync(legacy) && !existsSync(target)` 时重命名，符合「已存在 `.tasks` 不重复迁移、不覆盖数据」的验收要求。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
