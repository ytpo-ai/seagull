# 开发记录：REQ-0102（Seagull 任务看板 + 列表优化）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0102_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

Seagull 工作队列由单一列表升级为「列表 / 看板」双视图（默认看板）。看板 6 列（任务池 + 5 进度列），支持列显隐、列折叠、每列 20 条「更多」、截止 <1h 红框、状态独立配色；列表为表格形态，新增子行（技能 + 描述）。后续多轮 UI 打磨：编辑后刷新、列宽、状态标签。

## 2. 代码改动点

### 前端 `pages/WorkQueue.tsx`

- 双 tab（看板默认 / 列表）+ `BoardColumn`（每列独立 `useQuery` 分页 + 「更多」+ 折叠）+ `BoardCard`。
- 列显隐（复选框）+ 列折叠（chevron）。
- 截止 <1h 红框（`isDueSoon`）；`isBlocked` 原地标红。
- 列表表格：标题 / 状态 / 项目 / 负责人·执行Bot / 优先级 / 创建·截止 / 操作；**子行**展示「技能（顿号分隔）+ 描述」。
- 状态标签 `bot-completed` → `Bot完成`。

### 前端 `services/workQueueService.ts` / `components/ui/Badge.tsx`

- `unassigned` 筛选参数；`Badge` 增 `violet`/`muted`。

## 3. 关键设计决策 / 踩坑

1. **看板 query key 前缀（关键 bug）**：看板每列 query key 初为 `['work-queue-board', ...]`，与全局 `invalidateQueries(['work-queue'])` 前缀不匹配，导致**编辑/删除/验收后看板不刷新**（列表正常、看板失效）。改为 `['work-queue', 'board', ...]`，与列表共用 `work-queue` 前缀，一处失效同时刷新看板 + 列表。
2. **每列分页**：每列独立 `useQuery` + `pageSize` 状态（默认 20，「更多」+20），与列表的全局分页并存。
3. **列表子行**：`WorkItemRow` 返回 fragment（主行 `<tr>` + 子行 `<tr colSpan=7>`）；技能名走 `nameOfSkill` 映射、顿号分隔，描述 `line-clamp-2` 另起一行。
4. **列宽约束**：优先级、操作列头 `whitespace-nowrap`（防 header 换行）；操作行去 `flex-wrap`（防按钮换行）；「负责人·执行Bot」列 `w-[10em]` + `min-w-0` 让 `truncate` 真正生效（超长省略，不再撑宽列）。

## 4. 验证

- 前端 `tsc --noEmit` 通过（每轮改动后）。

## 5. 关联 Fix

- 编辑后看板/列表不刷新（query key 前缀）。
- 优先级/操作列头换行、操作按钮换行、负责人·执行Bot 列宽过宽。
- 状态标签 bot-completed → Bot完成。
