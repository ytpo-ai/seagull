# Requirement: REQ-0278_WORK_QUEUE_ASSIGNEE_FILTER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0278 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-7ff3cded-9c4c-4bff-a91c-48ea13c5b4f5 |
| 状态 | done |
| 创建日期 | 2026-12-30 |
| 最后更新 | 2026-12-30 |

## 2. 需求描述

### 2.1 背景

Seagull「工作」页（`/work-queue`）目前只有项目/状态/搜索筛选，缺少按「负责人」筛选的能力；团队任务变多后需要按人快速定位。

### 2.2 目标

任务页（列表 + 看板）新增「按负责人筛选」下拉（复用人类员工列表），默认「全部负责人」。

### 2.3 验收条件

- [x] 工具条出现「负责人」筛选下拉（人类员工，`EmployeeType.HUMAN`）。
- [x] 选择某负责人后，列表只显示 `assignee=该员工` 的任务；看板各列同步过滤。
- [x] 清除选择恢复「全部负责人」。

## 3. 技术方案摘要

- **后端**：`work-queue.controller.ts` 的 `list()` 增加 `@Query('assignee') assignee?: string` 并传入 `this.workQueueService.list({ ..., assignee })`；服务层 `list()` 已支持 `filter.assignee`（`work-queue.service.ts` 第 202 行），无需改 service。
- **前端**：`workQueueService.list()` 的 filters 增加 `assignee?: string` 透传；`WorkQueue.tsx` 新增 `assigneeFilter` state + 负责人 `<Select>`（复用已有 `employeeQuery`，`EmployeeType.HUMAN`），列表 `list()` 与看板 `BoardColumn` 查询透传 `assignee`（默认空 = 全部负责人）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/work-queue/work-queue.controller.ts`。
- **前端**：`app/frontend/src/services/workQueueService.ts`、`app/frontend/src/pages/WorkQueue.tsx`。
- **数据库**：无迁移。
- **API**：`GET /work-queue` 增加可选 `assignee` 查询参数（向后兼容）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0278_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 分支：`PLAN-0313/feat/work-queue-ui-simplify`。
- 负责人下拉复用已有 `employeeQuery`（`EmployeeType.HUMAN`），不新增查询。
- 2026-12-30 完工核验通过：controller `@Query('assignee')` 透传、前端 service/列表/看板过滤均已落地，后端单测 + 前端 tsc 通过。
