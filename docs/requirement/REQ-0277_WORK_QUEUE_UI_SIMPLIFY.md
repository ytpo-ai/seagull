# Requirement: REQ-0277_WORK_QUEUE_UI_SIMPLIFY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0277 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-7ff3cded-9c4c-4bff-a91c-48ea13c5b4f5 |
| 状态 | in-review |
| 创建日期 | 2026-12-30 |
| 最后更新 | 2026-12-30 |

## 2. 需求描述

### 2.1 背景

Seagull 管理台「工作」页（`/work-queue`）当前把「需求 / 任务」作为并列分类展示，`done` 终态同时挂「已完成」+「已验收/已驳回」双徽标，且详情为右侧抽屉（无独立 URL）。产品侧 D-028 已明确「完成 = 被验收人接受」。用户要求收敛这些展示与交互，使其与产品语义一致。

### 2.2 目标

1. 前端不再展示「需求/任务」分类（DB `type` 字段保留），列表/看板只面向「任务」。
2. `done` 终态按 `resolution` 只显示一个徽标：`accepted`→「已验收」（真正完成）、`rejected`→「已驳回」。
3. 任务详情由抽屉改为独立详情页 `/work-queue/:id`，带编辑与归档按钮。
4. 任务进入 `bot-completed` 及之后状态后不再支持编辑（前后端双重约束）。
5. 「删除」按钮改为「归档」，「已取消」状态改为「已归档」（复用现有软删除，状态机不变）。

### 2.3 验收条件

- [x] Seagull「工作」页不再出现「需求/任务」类型筛选、类型徽标、「拆解」按钮；新建固定为「任务」。
- [x] 页面副标题改为「人类员工验收完成的工作才是真正完成」。
- [x] 列表/看板中 `done+accepted` 显示单一「已验收」徽标（绿）、`done+rejected` 显示单一「已驳回」徽标（红），不再出现「已完成 + 已验收」双徽标。
- [x] 访问 `/work-queue/:id` 可直达任务详情页，含返回、编辑、归档按钮。
- [x] 任务状态为 `bot-completed`/`awaiting-review`/`done` 时，前端不展示「编辑」按钮；直接调 `PATCH /work-queue/:id` 返回 409。
- [x] 列表/看板/详情中「删除」统一改为「归档」，确认文案为归档语义；「已取消」统一改为「已归档」，归档条目仍默认列表隐藏。

## 3. 技术方案摘要

详见 [Plan §5 文件级实施指导](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md)。要点：

- 后端在 `work-queue.service.update()` 增加可编辑状态守卫（仅 `pending`/`in-progress`）。
- 前端列表/看板固定 `type='task'`，移除类型与拆解 UI。
- 前端新增 `WorkItemDetailPage` 与路由 `/work-queue/:id`，复用现有 `workQueueService.get(id)` / `listSessions(id)`。

### 影响范围

- **后端**：`work-queue.service.ts`（update 守卫）+ 对应 spec。
- **前端**：`WorkQueue.tsx`、新增 `WorkItemDetailPage.tsx`、`App.tsx` 路由、可能的 `useWorkItemNameMaps` hook。
- **数据库**：无迁移。
- **API**：`PATCH /work-queue/:id` 增加状态限制，无端点增删。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0277_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 分支：`PLAN-0313/feat/work-queue-ui-simplify`。
- Rock 本地工作台任务面板不在本需求范围内。
- 「状态跟踪」tab 展示历史 transition，维持「已完成」文案（history 无 resolution）。
