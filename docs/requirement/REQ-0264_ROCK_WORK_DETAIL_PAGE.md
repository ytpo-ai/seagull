# Requirement: REQ-0264_ROCK_WORK_DETAIL_PAGE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0264 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_DETAIL_PAGE_OPTIMIZATION](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-b6154653-15b2-45b0-a66b-6ba3f81a392e |
| 状态 | done |
| 创建日期 | 2026-12-24 |
| 最后更新 | 2026-12-25 |

## 2. 需求描述

### 2.1 背景

Rock 任务面板（`rock-tasks`）的详情 `Modal` 为单栏堆叠，底部展示「工作记录」（agent 上报的 session 事件），缺少「任务状态变化」视角，也没有任务编号与基础信息字段网格。

### 2.2 目标

1. 详情拆为「基础信息 / 状态跟踪」两个 tab。
2. header 展示「任务编号 + 关闭按钮」。
3. 基础信息：顶部字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签）→ 任务标题 → 任务描述。
4. 状态跟踪：任务状态变化（人/bot 操作｜操作后状态｜时间｜备注），不再展示工作记录（agent 上报事件）。
5. 执行会话关联（尽力而为）：展示执行会话 sessionId，可跳则跳。

### 2.3 验收条件

- [x] 详情内两个 tab（基础信息 / 状态跟踪）可切换。
- [x] header 显示任务编号（`number`，无则回退 `title`）与关闭按钮。
- [x] 基础信息 tab 顶部字段网格含 ID/编号/负责人/执行Bot/项目/优先级/标签，随后任务标题与描述。
- [x] 状态跟踪 tab 每行展示「人/bot 操作 + 操作后状态 + 时间」，且不再出现「工作记录」区块。
- [x] `TaskSummary` 解析 `number/tags/history`（含 status）。
- [x] rock-tasks 单测全绿；无硬编码文案（`verify-client-ui-i18n` 通过）。

## 3. 技术方案摘要

见 [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN §5.3](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md)。

### 影响范围

- **后端（云端 DTO，属 Seagull 仓库，REQ-0263 交付）**：`connector-gateway.toTaskDto` 透出 `number/tags/history`。
- **前端（Rock 仓库）**：`rock/packages/rock/rock-tasks/src/{types.ts,tasks.ts,client/TasksSection.tsx,client/locales.ts,client/rock-tasks.module.css}`。
- **数据库**：无。
- **API**：依赖 `GET /v1/connectors/gateway/tasks` 返回新增字段。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0264_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0263 的 `toTaskDto` 透出；契约以 PLAN-0307 §5.3 为准，可并行开发。
- 会话跳转映射风险见 PLAN-0307 §8。
- 执行会话关联（目标 5，best effort）：`TaskSummary` 无 `sessionId`、网关任务 DTO 未提供会话数据，本次未实现；验收条件未包含此项。
- 代码已合并：Rock 仓库 `development`（merge commit `e3db53565f`，原分支 `PLAN-0307/feat/work-detail-page-optimization` commit `4a04233bc9`）。
