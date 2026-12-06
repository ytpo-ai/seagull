# Development: REQ-0074_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0074 当前/历史双 Tab + 历史本地渲染](../requirement/REQ-0074_TASK_HISTORY_UI.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-17 |
| 状态 | 已完成 |

## 2. 实现摘要

任务管理页从「显示历史任务开关」改为「当前任务 / 历史任务」双 Tab：当前任务来自云端 `listTasks`（过滤终态），历史任务来自本地归档 `listArchivedTasks`；打开历史任务详情走 `getArchivedTask` 读本地 JSONL。工作记录弹窗新增 `task.definition`/`task.receipt`/`assistant.message`/`run.*` 等记录类型的标签与渲染。

## 3. 代码改动点

### 前端（rock/workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-tasks/src/client/TasksSection.tsx` | 双 Tab 状态、历史列表、`openRecords` 双数据源（current/history）、新记录类型 label/text/tone |
| `packages/rock/rock-tasks/src/client/locales.ts` | 新增 tab / historyEmpty / receipt / records.* 中英文案 |
| `packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 新增 `.tabs` 布局 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 纯前端展示 |

## 4. 验证结果

- [x] TypeCheck 通过（rock-tasks host + client）
- [x] 功能验证通过（依赖的 Remote 方法 `listArchivedTasks`/`getArchivedTask` 已由 REQ-0073 生成）
- 验证说明：`pnpm exec tsc --noEmit -p packages/rock/rock-tasks/tsconfig.client.json`

## 5. 踩坑记录

- 客户端 `ctx.remote.rockTasks` 类型由 typert 从 Host `@Remote` 方法生成，新增方法须先 `generate-typert` 再 typecheck。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |
