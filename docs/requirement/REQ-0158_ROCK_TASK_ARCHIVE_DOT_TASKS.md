# Requirement: REQ-0158_ROCK_TASK_ARCHIVE_DOT_TASKS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0158 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_CLIENT_OPTIMIZATION_PLAN](../plan/ROCK_CLIENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-b52e7e16-41ab-47c6-8699-55458888d747 |
| 状态 | in-review |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

Rock 本地任务归档骨架当前由 `rock-workspace` 与 `rock-tasks` 维护，归档文件落在显式目录名 `tasks/`（全局 `tasks/<taskId>.jsonl` 或项目 `projects/<projectId>/tasks/<taskId>.jsonl`）。需求改为隐藏目录 `.tasks`，与 `.rock` 等本地隐藏状态目录风格一致。

### 2.2 目标

1. 代码中所有「任务归档目录」路径片段由 `tasks` 改为 `.tasks`。
2. 启动时把已存在的旧 `tasks/` 目录迁移为 `.tasks/`（幂等，保留历史 `.jsonl`），避免历史任务在归档面板中丢失。

### 2.3 验收条件

- [ ] `rock-workspace` 创建骨架、解析任务路径、项目目录骨架均使用 `.tasks`。
- [ ] `rock-tasks` 的归档扫描（`scanTaskFiles`）扫描 `.tasks` 与 `projects/<projectId>/.tasks`。
- [ ] 启动迁移把旧 `tasks/`（含项目级）重命名为 `.tasks/`，且已存在 `.tasks/` 时不重复迁移、不覆盖数据。
- [ ] 相关单测（`workspace.spec.ts`、`work-records.spec.ts`）更新并通过。

## 3. 技术方案摘要

- 修改 `packages/rock/rock-workspace/src/service.ts`（`initialize`/`projectDir`/`setProjectDir`/`syncProjects`/`resolveTaskPath`）与 `index.ts` JSDoc。
- 修改 `packages/rock/rock-tasks/src/work-records.ts`（`scanTaskFiles` + JSDoc）。
- 在 `WorkspaceService.initialize()`/`ensureInitialized()`（或独立迁移函数）中：若 `<root>/tasks` 存在而 `<root>/.tasks` 不存在，则 `renameSync` 迁移；项目级 `projects/<slug>/tasks → projects/<slug>/.tasks` 同样处理（在 `syncProjects`/`projectDir` 中幂等迁移）。

### 影响范围

- **后端**：`rock-workspace`、`rock-tasks`。
- **前端**：无。
- **数据库**：无（本地文件系统）。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0158_DEVELOPMENT.md) | 已完成 |

## 5. 备注

- 迁移需幂等：目标 `.tasks` 已存在时跳过；迁移失败需明确报错（misconfiguration fails loud）。
