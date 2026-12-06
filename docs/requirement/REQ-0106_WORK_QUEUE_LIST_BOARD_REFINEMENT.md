# Requirement: REQ-0106

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0106 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（工作队列） |
| 所属 Plan | [WORK_QUEUE_LIST_BOARD_REFINEMENT_PLAN](../plan/WORK_QUEUE_LIST_BOARD_REFINEMENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-review |
| 创建日期 | 2026-11-20 |

## 2. 需求描述

工作队列页（`/work-queue`）在已完成的「列表/看板双视图」基础上，对齐产品命名与 UI 规范做一次界面收敛：

1. **命名统一**：侧边栏「任务管理 → 工作管理」，「任务队列 → 工作列表」；页面标题同步为「工作列表」。
2. **列表改表格**：列表视图由卡片行改为 `<table>`，列覆盖 标题/状态/项目/负责人/执行bot/优先级/截止时间/创建时间/操作，保留搜索、筛选、排序、分页。
3. **截止时间精确到分钟**：新建/编辑表单 `date` → `datetime-local`；列表/看板/详情统一 `YYYY-MM-DD HH:mm` 展示。
4. **看板卡片重构**（header / 内容区 / footer）：
   - header：工作分类（需求/任务）+ 优先级 + 过期倒计时（有 `dueAt` 即显示，已过期红字）。
   - 内容区：标题 → 所属项目 → 负责人 → 执行bot → 标签列表 → 技能列表（显示技能名）。
   - footer：创建时间 + 操作按钮。
5. **看板补齐操作入口**：卡片 footer 对齐列表行（编辑/验收/提交/解阻/更多：拆解·阻塞·删除）；删除改 `ConfirmDialog`（替换 `window.confirm`）。
6. **看板列**：列宽 `w-64 → w-80`；列头 chevron 折叠（折叠只收起卡片区、保留列头，列宽缩为原 1/2）；空列默认折叠；保留「列显隐」。
7. **name 解析补齐**：新增项目名、技能名解析，修复详情中「项目/技能」显示原始 id 的问题（UI.md §5.1.1）。

## 3. 验收条件

- [ ] 菜单与页面标题为「工作管理 / 工作列表」。
- [ ] 列表为 `<table>`，各列字段正确、可点击标题进详情，搜索/筛选/排序/分页可用。
- [ ] 截止时间可精确到分钟（新建/编辑/展示一致）。
- [ ] 看板卡片按 header/内容/footer 结构展示，倒计时随 `dueAt` 显示。
- [ ] 看板卡片可编辑/删除（删除二次确认）；列加宽、可折叠、空列默认折叠。
- [ ] 项目/技能显示 name 而非原始 id。
- [ ] `tsc`/`vite build` 通过。

## 4. 影响范围

| 层次 | 模块 |
|------|------|
| 前端 Page | `app/frontend/src/pages/WorkQueue.tsx` |
| 前端 Layout | `app/frontend/src/components/Layout.tsx` |

## 5. Fix 记录

（暂无）
