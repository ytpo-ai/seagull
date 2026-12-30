# Requirement: REQ-0281_WORK_QUEUE_COLLAPSE_NOTES_DESC

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0281 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-7ff3cded-9c4c-4bff-a91c-48ea13c5b4f5 |
| 状态 | draft |
| 创建日期 | 2026-12-30 |
| 最后更新 | 2026-12-30 |

## 2. 需求描述

### 2.1 背景

工作队列详情页「状态跟踪」与任务列表表格目前默认展开「备注」与「任务描述」等长文本，页面信息密度偏高。用户希望这些长文本默认折叠，点击后再展开。

### 2.2 目标

1. 详情页「状态跟踪」表格中每条记录的「备注」（note/reason）默认折叠，点击展开。
2. 任务列表表格中每行的「任务描述」默认折叠，点击展开。

### 2.3 验收条件

- [ ] 详情页「状态跟踪」的备注默认不展示，点击对应行/按钮后展示（可再次收起）。
- [ ] 任务列表每行描述默认不展示，点击「展开」后展示（可再次收起）。
- [ ] 折叠态不影响技能展示等既有内容。

## 3. 技术方案摘要

### 前端（仅前端，无后端改动）

- `WorkItemDetailPage.tsx`：状态跟踪表每条记录，`note`（`h.note || h.reason`）子行（当前约 259-266 行）默认不渲染；新增每条记录的展开态（如 `expandedNotes` Set 或行内 state）+ 点击 toggle 显示/收起备注。
- `WorkQueue.tsx`：列表子行（当前约 772-786 行）中的「任务描述」（约 782 行）默认折叠；新增行内「展开描述」toggle，展开后显示原文。技能行保持现状。

### 影响范围

- **后端**：无。
- **前端**：`app/frontend/src/pages/WorkItemDetailPage.tsx`、`app/frontend/src/pages/WorkQueue.tsx`。
- **数据库**：无。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0281_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 分支：`PLAN-0313/feat/work-queue-ui-simplify`。
- 折叠为纯前端交互，默认折叠、点击展开，可再次收起。
