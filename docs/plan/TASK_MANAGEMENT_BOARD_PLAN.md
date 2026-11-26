# Plan: 任务看板（Kanban）升级 + blocked 标志位改造

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0242 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | — |
| 创建日期 | 2026-11-20 |

> 类型：plan
> 状态：✅ 已确认（2026-11-20）
> 日期：2026-11-20
> 上游：产品文档 [`TASK_LIST.md`](../product/TASK_LIST.md) · UI [`ui/WORK_QUEUE.md`](../product/ui/WORK_QUEUE.md) · [`ui/ROCK_TASK_PANEL.md`](../product/ui/ROCK_TASK_PANEL.md)

## 1. 背景

工作队列当前只有单一列表。产品定稿升级为看板：Seagull「列表 / 看板」双 tab（默认看板）、Rock 纯看板，按进度分列；`blocked` 由独立状态改为「原地标红」标志位。

## 2. 目标

1. `blocked` 移出 `status` 枚举，改为 `isBlocked` 布尔标志 + `blockReason`，`status` 保留进度（方案 A）。
2. Seagull：列表/看板双 tab；看板 6 列（任务池 + `pending`/`in-progress`/`bot-completed`/`awaiting-review`/`done`）；列显隐复选框；截止 <1h 红框；状态独立配色；任务池 = 未分配（`assignee` 空 且 `executorId` 空）。
3. Rock：纯看板（去掉「当前任务/历史任务」tab），6 列 + 列显隐 + 配色，`done` 并入看板列。

## 3. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0101 | blocked 状态 → isBlocked 标志（后端 + 两侧前端适配） | [链接](../requirement/REQ-0101_BLOCKED_AS_FLAG.md) | draft |
| REQ-0102 | Seagull 任务看板 | [链接](../requirement/REQ-0102_SEAGULL_TASK_BOARD.md) | draft |
| REQ-0103 | Rock 任务看板 | [链接](../requirement/REQ-0103_ROCK_TASK_BOARD.md) | draft |

## 4. 关键影响点

- **后端**：work-item schema（status 6 态 + `isBlocked`/`blockReason`）、contracts（迁移表移除 blocked）、service（`block`/`unblock` 只翻转标志）、`list` 新增「未分配」筛选。
- **前端 Seagull**：`WorkQueue.tsx`（双 tab + 看板组件 + 列显隐 + 截止红框 + 状态独立配色）、`workQueueService.ts`、`Badge` 组件扩展（补 `violet`/`muted`）。
- **前端 Rock**：`rock-tasks` `TasksSection.tsx`（纯看板 + 去 tab + 列显隐 + 配色）、`locales.ts`、`status.ts`。
- **文档**：ENUMS §12（已更新为 🔶 待迁移）、product/UI 文档（已定稿）。

## 5. 风险与依赖

- REQ-0102/0103 依赖 REQ-0101（原地标红需 `isBlocked` 标志）。
- 任务池需后端新增「未分配」筛选参数（`assignee` 空 且 `executorId` 空），参数名待定。
- 看板按列分页（每列 20 + 「更多」），列表为全局分页，两种数据策略并存。
- 截止 <1h 前端实时判断，需刷新/倒计时。
- Rock 看板跨子仓库，遵循其 UI 规范（locale 字典、组件库、snapshot）。

## 6. 验收标准

- [ ] 阻塞任务后 `status` 不变、`isBlocked=true`；解阻 `isBlocked=false`。
- [ ] Seagull 双 tab 默认看板；6 列正确分列；列显隐、截止红框、状态独立配色生效；任务池只含未分配任务。
- [ ] Rock 纯看板，`done` 并入看板列，无「当前任务/历史任务」tab。
