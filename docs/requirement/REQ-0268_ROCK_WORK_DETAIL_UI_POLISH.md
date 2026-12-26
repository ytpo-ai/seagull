# Requirement: REQ-0268_ROCK_WORK_DETAIL_UI_POLISH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0268 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_DETAIL_PAGE_OPTIMIZATION](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-58e3b30d-6211-4e34-b27d-91f7466e7d4f |
| 状态 | done |
| 创建日期 | 2026-12-25 |
| 最后更新 | 2026-12-25 |

## 2. 需求描述

### 2.1 背景

PLAN-0307 / REQ-0264 交付 Rock 任务面板详情（双 tab + 状态跟踪）后，Rock 端仍使用居中 `Modal` 弹窗，基础信息字段/分区与 Seagull 前端不一致；状态跟踪仍把备注作为最后一列并依赖 `from`/`to` 解析历史；Seagull 已完成一轮细节优化（REQ-0267）。

### 2.2 目标

1. Rock 详情从居中 `Modal` 改为**右侧抽屉**，与 Seagull 前端交互一致（header 展示编号/标题 + 关闭按钮；双 tab）。
2. 基础信息字段/分区与 Seagull 对齐：顶部 badges → 字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签/截止/阻塞原因）→ 标题 → 描述 → 技能 → 完成备注；移除 Rock 独有的「创建时间」字段。
3. 状态跟踪去掉备注列，备注显示在操作行下方；不再依赖/展示 `from`/`to`。
4. 基础信息展示「完成备注」（最近一条 `bot-completed` 非空 note，即任务完结证明）。

### 2.3 不在范围

- **不补「执行会话」区块**（用户确认；不新增网关会话列表接口）。
- 不新增/改动详情内的验收、提交、运行等动作按钮（沿用列表/看板现有入口）。
- 不改任务列表/看板交互与派发流程。

### 2.4 验收条件

- [x] Rock 任务详情为右侧抽屉（非居中弹窗），宽 `min(50vw, 100vw)`，可滚动。
- [x] 基础信息字段/分区与 Seagull 对齐；无 Rock 独有「创建时间」字段。
- [x] 状态跟踪表无备注列；备注显示在操作行下方；界面不展示 from/to。
- [x] 基础信息显示「完成备注」（存在最近一条 `bot-completed` 非空 note 时），位置在基础信息 tab 尾部。
- [x] `TaskHistoryEntry` 不再依赖 from/to；无 from/to 的新数据与带 from/to 的旧数据都能解析。
- [x] rock-tasks 单测全绿；`verify-client-ui-i18n` 通过。

## 3. 技术方案摘要

见 [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN §10.3.2](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md)。

### 影响范围

- **前端（Rock 仓库）**：`rock/packages/rock/rock-tasks/src/types.ts`、`tasks.ts`、`client/TasksSection.tsx`、`client/locales.ts`、`client/rock-tasks.module.css`、`tests/rock-tasks.spec.ts`。
- **后端（Seagull 仓库，属 REQ-0267 交付）**：网关 `toTaskDto` 停止透出 history 的 from/to。
- **数据库**：无。
- **API**：依赖网关任务 DTO 的 history 字段（不再含 from/to）。
- **文档**：`docs/product/ui/ROCK_TASK_PANEL.md` 详情抽屉段。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0268_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0267 的网关 DTO 变更；两任务按 `groupSlug=PLAN-0307` 串行。
- enhance 复用分支 `PLAN-0307/feat/work-detail-page-optimization`（Rock 仓已自 main 重建）。
