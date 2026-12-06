# Requirement: REQ-0077 任务归档持久索引

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0077 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-18 |
| 最后更新 | 2026-11-18 |

## 2. 需求描述

### 2.1 背景

`TaskArchiveStore.listArchived()` 当前每次调用都全量扫目录 + 读每个 `.jsonl`，UI 轮询 / 切换历史 Tab 都会触发。需要像 DSH 的 session header 索引那样，维护一份持久「缩影」，让检索走索引文件而非扫文件。

### 2.2 目标

1. 新增持久索引文件 `archive-index.json`（默认 `.rock/archive-index.json`，可配），为所有任务的扁平统一缩影（每条带 `projectId`，`null` 表示全局任务）。
2. 写入时增量更新索引并落盘（`openTask` / `writeReceipt`）。
3. 启动时 reconcile：扫工作空间一次，重建索引，清理已消失文件条目。
4. `listArchived()` 直接读内存索引（不再扫文件）；`getArchived()` 按需读完整文件。
5. projects 继续用 `rock-workspace` 的 `projects.json` 缩影（`listProjects()` 读内存）。

### 2.3 验收条件

- [ ] 存在 `archive-index.json`，结构为 `{ version, tasks: [{ taskId, projectId, title, status, resolution?, executorId?, createdAt?, receipt? }] }`
- [ ] `openTask` / `writeReceipt` 后索引文件同步更新
- [ ] 重启后 `listArchived()` 与工作空间实际文件一致（新增/删除文件被 reconcile）
- [ ] `listArchived()` 不再扫描/读取 `.jsonl` 文件
- [ ] 项目任务（有 projectId）与全局任务（projectId=null）都在同一份扁平索引中

## 3. 技术方案摘要

- `TaskArchiveStore` 新增 `indexPath` 配置与 `Map<taskId, ArchivedTaskSummary>` 内存索引。
- `openTask` / `writeReceipt` 更新索引并 `persistIndex()`（原子写）。
- `replay()` 改为扫描工作空间一次，逐文件读 header + definition + receipt 行构建条目，重建 `taskPath` + 索引并落盘。
- `listArchived()` 返回 `[...index.values()].sort(createdAt desc)`，无文件 I/O。
- 新增 `ArchiveIndex` / `ArchivedTaskSummary.createdAt` 类型。

### 影响范围

- **rock**：`packages/rock/rock-tasks`（`types.ts`、`work-records.ts`、`index.ts`、tests）、`rock-app/cordis.patch.yml`（`indexPath` 配置）
- **后端 / 数据库 / API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0077_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 启动 reconcile 目前为全量重建（一次性成本）；若任务量增大，可加 stat-revision 缓存只读变更文件。
