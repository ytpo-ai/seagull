# Requirement: REQ-0068

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0068 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（任务队列） |
| 所属 Plan | [TASK_MANAGEMENT_UI_REWRITE_PLAN](../plan/TASK_MANAGEMENT_UI_REWRITE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-17 |

## 2. 需求描述

### 2.1 背景

`WorkQueue.tsx` 仍是手写阶段：原生控件、硬编码色值、useState 缓存、modal 当 Sheet、原始 id 与英文 action、无分页/搜索/排序、`window.confirm`、无权限态、创建无 catch。

### 2.2 目标

1. 建立 `src/components/ui/`（headless 封装 Select/Button/Sheet/Dialog/Table/AlertDialog）。
2. `WorkQueue.tsx` 全面重写：react-query、Sheet、语义色、分页/搜索/排序、四态、AlertDialog、历史/事件标签本地化。

## 3. 验收条件

对照 `docs/rules/UI.md` §5/§6/§7 逐条通过：

- [ ] 无原生控件 / 硬编码色值 / useState 缓存
- [ ] 四态（loading/empty/error/permission）+ 分页/搜索/排序齐备
- [ ] 历史 action 与 from→to、事件 toolId/stepId 本地化

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/frontend/src/components/ui/` | 新增 Select/Button/Sheet/Dialog/Table/AlertDialog |
| `app/frontend/src/pages/WorkQueue.tsx` | 重写 |
| `app/frontend/src/services/workQueueService.ts` | 保持或微调 |

## 5. Fix 记录

（暂无）
