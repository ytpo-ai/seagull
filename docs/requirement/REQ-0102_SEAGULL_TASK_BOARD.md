# REQ-0101：Seagull 任务看板

> 全局编号：REQ-0102
> 状态：in-review
> 所属 Plan：[TASK_MANAGEMENT_BOARD_PLAN](../plan/TASK_MANAGEMENT_BOARD_PLAN.md)
> 所属 Feature：[WORK_QUEUE](../feature/WORK_QUEUE.md)
> UI 描述：[ui/WORK_QUEUE.md](../product/ui/WORK_QUEUE.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0102 |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 需求背景

工作队列当前只有单一列表。产品定稿：Seagull 用「列表 / 看板」双 tab，默认看板，按进度 6 列分列，并支持列显隐、截止高亮、状态独立配色。

## 2. 需求目标

1. **双视图**：`WorkQueue.tsx` 加「看板 / 列表」tab，默认看板。
2. **看板 6 列**：任务池（`task` 且 `assignee` 空 且 `executorId` 空）→ 待处理 `pending` → 执行中 `in-progress` → Bot 已完成 `bot-completed` → 待验收 `awaiting-review` → 已完成 `done`；`blocked` 卡片原地标红（依赖 REQ-0101）。
3. **列显隐**：复选框组，默认全展示，隐藏栏不渲染/不拉取，勾选状态 localStorage 记忆。
4. **截止 <1h**：卡片红边框 + 红半透明背景（按 `dueAt` 实时判断）。
5. **状态独立配色**：7 态各一色（灰/蓝/黄/紫/红/绿/深灰），扩展 `Badge` 组件（补 `violet`/`muted`）。
6. **每列分页**：每列默认 20 条，「更多」按钮 +20（按列独立分页）。

## 3. 验收条件

- [ ] 双 tab 切换正常，默认看板。
- [ ] 6 列分列正确（任务池只含未分配任务）。
- [ ] 列显隐、截止红框、状态独立配色、每列「更多」生效。
- [ ] `blocked` 卡片原地标红（isBlocked）。
- [ ] 四态（加载/空/错误/权限）覆盖；`tsc`/测试通过。

## 4. 影响范围

| 层次 | 模块 |
|------|------|
| 前端 Page | `app/frontend/src/pages/WorkQueue.tsx`（+ 看板子组件） |
| 前端 Service | `app/frontend/src/services/workQueueService.ts` |
| 前端组件 | `app/frontend/src/components/ui/Badge.tsx`（扩 variant） |
| 后端 | `list` 新增「未分配」筛选参数（任务池查询） |

## 5. 交付物与追溯

- Development：[REQ-0102_DEVELOPMENT](../development/REQ-0102_DEVELOPMENT.md)
- Fix：无
