# Development: REQ-0073_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0073 每任务 JSONL 归档 + 任务回执 skill](../requirement/REQ-0073_TASK_JSONL_ARCHIVE.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-17 |
| 状态 | 已完成 |

## 2. 实现摘要

把原先单文件 `.rock/task-work-records.jsonl` 升级为「一任务一 JSONL 归档」：每个任务一个 DSH 风格文件（首行 header + 逐行事件），落在 `tasks/<taskId>.jsonl` 或 `projects/<projectId>/tasks/<taskId>.jsonl`，记录任务定义快照、执行事件（含 `assistant/message` + usage）与任务回执。`TaskArchiveStore` 扫描工作空间索引历史；任务会话 cwd 注入 workspace root；注册 `rock-task-receipt` skill 并注入任务上下文到执行 bot 提示词，`submitTask` 时引擎兜底补写回执。

## 3. 代码改动点

### rock（workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-tasks/src/work-records.ts` | 新增 `TaskArchiveStore`（openTask/record/writeReceipt/ensureReceipt/list/replay/listArchived/getArchived），读路径走磁盘以兼容 bot 直接写回执 |
| `packages/rock/rock-tasks/src/types.ts` | 扩展 `TaskWorkRecordType` 与字段；新增 `TaskHeader`/`TaskReceipt`/`ArchivedTaskSummary` |
| `packages/rock/rock-tasks/src/index.ts` | 用 workspace 解析路径、`meta.cwd` 注入、`openTask`、`registerReceiptSkill`、`taskPrompt` 注入、`submitTask` 兜底、新增 `listArchivedTasks`/`getArchivedTask` Remote |
| `packages/rock/rock-tasks/tests/work-records.spec.ts` | 重写为 `TaskArchiveStore` 单测（6 条） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 归档为本地 JSONL 文件，无数据库变更 |

## 4. 验证结果

- [x] 单元测试通过（rock-tasks 6/6）
- [x] TypeCheck 通过（rock-tasks host + client）
- [x] 功能验证通过（typert codegen 通过，`listArchivedTasks`/`getArchivedTask` 进入 Remote 客户端）
- 验证说明：`pnpm exec vitest run packages/rock/rock-tasks/tests/work-records.spec.ts`；`pnpm exec tsx scripts/generate-typert.ts`；`tsc --noEmit`

## 5. 踩坑记录

- `TaskWorkRecord.data` 若用 `Record<string, unknown>`，typert 报 `Remote boundary contains unconstrained unknown data`，改为 `TaskSummary | TaskReceipt` 联合类型。
- `readFileSync` 来自 `node:fs`（`node:fs/promises` 没有同步版）。
- `exactOptionalPropertyTypes: true` 下，可选 `usage` 需条件展开，不能直接传 `undefined`。
- 新增 `@Remote` 方法后必须先跑 `generate-typert` 再 typecheck，否则客户端类型缺新方法。
- `turn/end` 的 `reason` 是 `TurnEndReason` 对象，不能 `String()`（否则得到 `[object Object]`），应取 `reason.kind`；会话事件记录需携带 `seq`（`event.seq`）作序列号。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |
