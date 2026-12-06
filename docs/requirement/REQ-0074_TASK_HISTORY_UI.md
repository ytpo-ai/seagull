# Requirement: REQ-0074 当前/历史双 Tab + 历史本地渲染

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0074 |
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

任务管理页目前只有「是否显示 done 任务」的开关，任务列表全部来自云端。引入本地归档后，历史任务应改为本地 JSONL 数据源渲染。

### 2.2 目标

1. 任务管理页拆为「当前任务 / 历史任务」两个 Tab。
2. 当前任务：非终态（pending/planning/planned/in-progress/awaiting-review/blocked），数据来自云端 `listTasks`。
3. 历史任务：终态（done/cancelled），数据来自本地 `TaskArchiveStore` 索引。
4. 打开历史任务详情 → 读该任务 JSONL 全文，渲染「需求快照 / 执行时间线 / 任务回执」。

### 2.3 验收条件

- [ ] 任务管理页出现「当前任务 / 历史任务」Tab
- [ ] 当前任务列表来自云端，不含终态任务
- [ ] 历史任务列表来自本地 JSONL 索引，展示任务标题/状态/回执摘要
- [ ] 历史任务详情展示需求快照 + 执行时间线 + 任务回执

## 3. 技术方案摘要

- `rock-tasks` Host 新增 `listArchivedTasks()` Remote（读 `TaskArchiveStore` 索引摘要）与 `getArchivedTask(taskId)`（读单文件全文解析）。
- Client `TasksSection.tsx` 拆双 Tab；历史 Tab 调 `listArchivedTasks`，详情弹窗调 `getArchivedTask` 渲染三段（定义/时间线/回执）。
- 移除原 `showHistory` 开关语义，由双 Tab 取代。

### 影响范围

- **rock**：`packages/rock/rock-tasks/src/client/`（TasksSection + locales）、`src/index.ts`（新增 Remote 方法）
- **后端**：无
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0074_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- 历史任务详情渲染依赖 REQ-0073 的 JSONL 解析约定（header/definition/events/receipt）。
