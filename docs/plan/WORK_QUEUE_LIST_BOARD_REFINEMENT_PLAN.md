# Plan: 工作队列「列表/看板」界面收敛

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0245 |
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
> 上游：产品文档 [`ui/WORK_QUEUE.md`](../product/ui/WORK_QUEUE.md) · 通用 UI 规则 [`rules/UI.md`](../rules/UI.md)

## 1. 背景

工作队列页已完成「列表 / 看板」双视图，但命名仍是「任务管理 / 任务队列」，列表是卡片行、截止时间只有日期、看板卡片信息结构杂乱且缺编辑/删除入口。本次按产品命名与 UI 规范做一次界面收敛。

## 2. 目标

1. 命名统一：任务管理 → 工作管理、任务队列 → 工作列表。
2. 列表视图改表格；截止时间精确到分钟。
3. 看板卡片按 header/内容/footer 三段结构展示，补齐编辑/删除等操作。
4. 看板列加宽、可折叠、空列默认折叠。
5. 项目名/技能名解析，消除原始 id 展示（UI.md §5.1.1）。

## 3. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0106 | 工作队列列表/看板界面收敛 | [链接](../requirement/REQ-0106_WORK_QUEUE_LIST_BOARD_REFINEMENT.md) | in-review |

## 4. 关键影响点

- **前端**：`WorkQueue.tsx`（列表表格化 + 卡片重构 + 列折叠 + 截止 datetime + name 解析 + ConfirmDialog）、`Layout.tsx`（菜单改名）。
- **后端**：无（`dueAt` 已是 ISO 字符串，无需改动）。
- **文档**：`docs/feature/WORK_QUEUE.md` 追溯表、`docs/product/ui/WORK_QUEUE.md`。

## 5. 风险与依赖

- 列表表格列较多（9 列），窄屏横向滚动；如需进一步收敛可「列进详情」（UI.md §2）。
- 看板倒计时为渲染时计算（随查询刷新更新），未做每秒实时 tick。
- 列折叠状态随「列显隐」隐藏/显示会重置（组件卸载），可接受。

## 6. 验收标准

见 [REQ-0106](../requirement/REQ-0106_WORK_QUEUE_LIST_BOARD_REFINEMENT.md) §3。
