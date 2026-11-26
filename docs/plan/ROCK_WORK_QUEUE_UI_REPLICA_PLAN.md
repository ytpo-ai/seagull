# Plan: 复刻 Seagull 工作队列 UI 到 Rock 工作队列面板

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0246 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | — |
| 创建日期 | 2026-11-21 |

> 类型：plan
> 状态：✅ 已确认（2026-11-21）
> 日期：2026-11-21
> 上游：产品文档 [`ui/WORK_QUEUE.md`](../product/ui/WORK_QUEUE.md) · [`ui/ROCK_TASK_PANEL.md`](../product/ui/ROCK_TASK_PANEL.md) · Rock UI 规范 [`workspace/rock/docs/rules/UI.md`](../../workspace/rock/docs/rules/UI.md)

## 1. 背景

Seagull 管理台的「工作队列」已完成「列表 / 看板」双视图，UI 形态（标题区 + 视图切换 + 工具条 + 看板卡片三段结构 + 列表 + 详情抽屉）已收敛为产品定稿。Rock 员工工作台的「Work Queue」面板（`rock-tasks`）目前仍是纯看板，缺列表视图、卡片三段结构、截止倒计时、列折叠与详情抽屉。本次按 Seagull 的 UI 形态，将相同界面复刻到 Rock 的「工作队列」面板，同时保留 Rock 员工侧操作与 Rock 设计系统约束。

## 2. 目标

1. 页面骨架：标题区 + `SegmentedTabs`（看板｜列表，默认看板）+ 工具条（搜索 / 类型筛选 / 项目筛选 / 列显隐(仅看板) / 刷新）。
2. 看板卡片按 header / 内容区 / footer 三段结构重写，含截止倒计时（已过期红、<1h 黄）、blocked/due<1h 红边框。
3. 看板列折叠：列头 chevron 折叠、空列默认折叠、折叠只收卡片区保留列头、列宽缩半；保留列显隐。
4. 列表视图：`AnimatedRows` + `DisclosureRow` 行列表（Rock 规范，不用裸 `<table>`），行展示 类型/标题/状态/项目/负责人·执行Bot/优先级/截止倒计时/操作，展开显示技能+描述；复用搜索、客户端筛选/排序/分页。
5. 详情抽屉：`Modal` 内信息（字段 + 技能 + 描述）+ 工作记录（复用现有 `listWorkRecords`）。

## 3. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0107 | Rock 工作队列 UI 复刻（看板+列表双视图） | [链接](../requirement/REQ-0107_ROCK_WORK_QUEUE_UI_REPLICA.md) | in-progress |

## 4. 关键影响点

- **前端（Rock）**：`workspace/rock/packages/rock/rock-tasks/src/client/TasksSection.tsx`、`locales.ts`、`status.ts`、`rock-tasks.module.css`。
- **后端（Seagull gateway）**：`connector-gateway.service.ts`（`toTaskDto` 技能 id → `{id,name}`）+ `work-queue.service.ts`（`resolveSkillNames`），供 Rock 展示技能名。
- **测试**：`rock-tasks` 相关 spec；`connector-gateway.service.spec.ts` / `work-queue.service.spec.ts`。
- **文档**：`docs/feature/WORK_QUEUE.md` 追溯表。

## 5. 风险与依赖

- Rock `TaskSummary` 无 `tags` / `history`：标签字段省略；详情用「工作记录」替代 Seagull 的「状态历史」。
- Rock 侧无员工名解析服务：负责人字段在员工台上下文显示「本人 / You」或「未分配」，不裸展示 id。
- Rock `listTasks` 全量返回：列表分页/筛选/排序走客户端实现（与现有看板客户端分组一致）。
- 遵循 Rock UI 规范：禁裸 `table/select/button`，用 `SegmentedTabs`/`AnimatedRows`/`DisclosureRow`/`Tag`/`--dsw-*` token。

## 6. 验收标准

见 [REQ-0107](../requirement/REQ-0107_ROCK_WORK_QUEUE_UI_REPLICA.md) §3。
