# 工作队列（任务列表 / 看板）UI 描述 — Seagull

> 关联产品文档：`docs/product/TASK_LIST.md`
> 状态：⚠️ 待确认
> 通用规则：`docs/rules/UI.md`（权威）

## 1. 背景与目标

Seagull 管理台的「工作队列」是团队视角的「义务传递」面板：管理者/成员创建任务、指派执行 Bot、跟踪推进、验收。原为单一列表，升级为 **列表 / 看板双视图**，默认看板，让人按进度一屏看全；前端仅展示任务（需求概念仅保留在 DB/后端/Rock 侧）。

## 2. 页面定位与入口

| 项 | 值 |
|---|---|
| 路由 | `/work-queue`（列表/看板）；`/work-queue/:id`（任务详情独立页） |
| 菜单位置 | 侧边栏「工作管理」→「工作列表」 |
| 页面类型 | 列表 + 看板（双视图，默认看板） |
| 权限 | 管理员 / 项目成员（鉴权由网关 + 全局守卫承担，与 skills 一致） |

## 3. 页面结构（自上而下）

```
标题区：标题「工作」+ muted 描述「人类员工验收完成的工作才是真正完成」+ 「新建」主按钮（右上）
   ↓
工具条（两视图共享）：搜索 + 项目筛选 + 负责人筛选（人类员工，默认「全部负责人」）
   ↓
视图 Tab：看板（默认）| 列表（列表附加状态筛选 + 排序；看板附加列显隐）
   ↓
主体：
  ├─ 看板：水平滚动 6 栏（任务池 + 5 进度列，栏可勾选显隐 / 折叠）
  └─ 列表：表格（标题/状态/项目/负责人/执行bot/优先级/截止/创建/操作）+ 分页
   ↓
弹层：新建 / 编辑 / 验收 / 阻塞 / 归档确认
   ↓
详情独立页：`/work-queue/:id`（返回 / 编辑 / 归档；单列：字段网格 + 状态跟踪 + 标题/描述原文）
   ↓
四态：加载 / 空 / 错误（重试）/ 权限
```

## 4. 看板设计（Card Board）

### 4.1 列结构（7 栏）

| 顺序 | 栏 | 内容 | 备注 |
|---|---|---|---|
| 1 | 任务池 | `type=task` 且 `assignee` 空 且 `executorId` 空 | 未分配（负责人与执行者均为空） |
| 2 | 待处理 | `status=pending`（不含任务池） | 已分配待执行 |
| 3 | 执行中 | `status=in-progress` | bot 执行中 |
| 4 | Bot完成 | `status=bot-completed` | bot 跑完，待人工提交 |
| 5 | 待验收 | `status=awaiting-review` | 已提交审核 |
| 6 | 已完成 | `status=done`（含 `resolution`） | 终态 |

> `blocked` 不进列：卡片原地标红（见 §4.5）。

### 4.2 卡片（工作卡片）

卡片按三段结构展示（header / 内容区 / footer）：

- **header**：任务编号 + 优先级；`done` 终态按 `resolution` 显示单一状态徽标（`accepted`→「已验收」绿、`rejected`→「已驳回」红）；有 `dueAt` 时显示过期倒计时（已过期红字、临近 <1h 黄字）。
- **内容区**（依次）：标题（可点击跳转 `/work-queue/:id`）→ 所属项目 → 负责人 → 执行bot → 标签列表 → 技能列表（显示技能名）。
- **footer**：创建时间 + 操作按钮（编辑/验收/提交/解阻，低频操作折叠「更多」：阻塞·归档）。

> 列表/看板只展示任务（前端固定 `type=task`），不再展示「需求/任务」分类、类型筛选与「拆解」入口。状态主要由所在列承载；`blocked`/`resolution` 作为 header 附加徽标原地标红/展示。归档对应软删除（`cancelled`，前端展示为「已归档」），归档条目默认列表隐藏。

### 4.3 截止高亮

`dueAt` 距今 < 1 小时 → 卡片 **红边框 + 红色半透明背景**（语义色 `error`，禁硬编码）。前端按当前时间实时判断，随刷新/倒计时更新。

### 4.4 每列分页（更多）

每列默认展示 **20 条**；列底「更多」按钮，点击一次 +20（**按列独立分页**）。列内按 `createdAt` 或 `updatedAt` 排序。

### 4.5 blocked 卡片（原地标红）

不设独立「阻塞」栏：卡片被阻塞后**留在原进度列**，卡片带红「阻塞」标签（红边框 + 红色半透明背景，与截止高亮同属 `error` 语义）；「解除阻塞」后恢复原状态。

> 数据模型（方案 A，已确认）：`blocked` 从 `status` 移除，改为 `isBlocked` 布尔标志 + `blockReason`；`status` 保留进度；阻塞/解阻只翻转 `isBlocked`，不动进度。

### 4.6 列显隐（复选框）与列折叠

看板工具条提供「列显隐」复选框组（下拉面板），可勾选「展示 / 不展示」各栏：

- 默认全部展示。
- 隐藏的栏不渲染、不拉取该栏数据（减少请求）。
- 勾选状态前端记忆（localStorage，按用户/浏览器），刷新后保留。

每列列头提供 chevron 折叠开关：折叠只收起卡片区、保留列头，列宽缩为原 1/2（`w-80 → w-40`）。**空列默认折叠**；用户手动展开/折叠后以手动为准。

## 5. 列表设计

列表 = `<table>`（`w-full text-sm`），列：标题（可点击进详情）/状态/项目/负责人·执行Bot/优先级/创建·截止/操作，保留分页（`pageSize=20`）、搜索、筛选、排序。截止时间展示到分钟（`YYYY-MM-DD HH:mm`）。

- **子行**：每个条目下方可有一行子行（`colSpan` 跨全表），**技能在前**（`技能：A、B、C`，顿号分隔、显示技能名），**描述另起一行**（`line-clamp-2`）。
- **列宽约束**：优先级、操作列头 `whitespace-nowrap`（防换行）；操作行不换行；「负责人·执行Bot」列宽 `10em`，超长姓名 `truncate` 省略。

## 6. 详情 / 弹层

弹层沿用：`EditTaskModal`、`ReviewModal`（通过/驳回/继续）、`ReasonModal`（阻塞原因）、`CreateTaskModal`（新建任务，两步向导，固定为 task）；归档使用统一 `ConfirmDialog`。

### 6.1 任务详情独立页（`WorkItemDetailPage`，路由 `/work-queue/:id`）

- **形态**：独立页面，支持直链访问与刷新直达；顶部左侧为「返回」按钮（回 `/work-queue`）+ 任务编号（`item.number`，缺失回退 `item.id`）+ 单一状态徽标（`done` 按 `resolution` 合并为已验收/已驳回）+ 阻塞徽标；右侧为「编辑」「归档」按钮。**编辑按钮仅在 `pending`/`in-progress` 展示**（`bot-completed` 及之后状态前后端均禁止编辑，后端 `PATCH /work-queue/:id` 返回 409）；归档按钮在非 `done`/`cancelled` 时展示，确认后调 `cancel`（软删除），文案统一为归档语义。
- **单列布局**：无 tab。
- **字段网格**（ID/编号/负责人/执行Bot/项目/优先级/标签/截止/阻塞原因）→ **状态跟踪**（小节标题 + 表格）→ 任务标题 → 描述（纯文本，保留换行）→ 关联技能 → 内联操作按钮（`bot-completed` 的「提交验收」、阻塞时「解除阻塞」；**待验收不提供「验收通过」「继续」**，验收走列表行「验收」入口弹窗）→ 子任务（requirement，保留查询但不再展示类型徽标）→ **完成备注**（存在最近一条 `action=bot-completed` 且非空 `note` 时，展示在执行会话上方）→ 执行会话（`GET /work-queue/:id/sessions`，支持复制 sessionId 与跳转 `/agents/:agentId/sessions/:sessionId`）。
- **状态跟踪表格**：3 列「人/bot 操作｜操作后状态｜时间」；不渲染 `from`/`to`；备注（`note || reason`）以整行子行（`colSpan`）显示在对应操作行下方，无备注不渲染空行。操作后状态按 `history.status` 展示，旧数据缺 `status` 时按 action 推断或显示 `—`（历史无 `resolution`，维持「已完成」文案）。进入执行中记录为 `<执行bot> · 执行`。

## 7. 视觉与文案规范

### 7.1 状态标签配色（7 态独立，列表 + 看板一致）

| 状态 | 文案 | 语义色 |
|---|---|---|
| pending | 待处理 | 灰 `neutral` |
| in-progress | 执行中 | 蓝 `info` |
| bot-completed | Bot完成 | 黄 `warning` |
| awaiting-review | 待验收 | 紫 `violet` |
| blocked | 阻塞 | 红 `error` |
| done + accepted | 已验收 | 绿 `success` |
| done + rejected | 已驳回 | 红 `error` |
| cancelled | 已归档 | 深灰 `muted` |

> `done` 终态仅显示单一状态徽标（按 `resolution` 显示「已验收」或「已驳回」），不再与「已完成」双徽标并列；其余状态与阻塞保持独立配色。需扩展 `Badge` 组件（现有 5 个 variant → 补 `violet` / `muted` 等，或改用语义 token），保证各态各一色、暗色主题可用（UI.md §5.6：禁硬编码色值）。

## 8. 数据契约（草案，以 requirement 开发文档为准）

- 列表：`GET /work-queue?type=task&status=&search=&sortBy=&sortDir=&page=&pageSize=`（前端固定 `type=task`，DB `type` 字段保留）。
- 看板（按列拉取）：`GET /work-queue?status=<col>&type=task&page=&pageSize=20`，「更多」= 该列 `page+1`。
- 详情：`GET /work-queue/:id`；编辑：`PATCH /work-queue/:id`（仅 `pending`/`in-progress` 可编辑，其余状态返回 409）；归档：`POST /work-queue/:id/cancel`（软删除）。
- 任务池：需后端新增「未分配」筛选（`assignee` 空 且 `executorId` 空），参数名待 requirement 定义（如 `unassigned=true` 或 `pool=true`）。

## 9. 边界与后续

- **本界面负责**：Seagull 侧列表/看板双视图、任务池、截止高亮、状态独立配色。
- **本界面不负责**：拖拽换列；Rock 员工工作台的任务看板（见 `ROCK_TASK_PANEL.md`）。
- **Deferred**：看板拖拽、看板列排序 / 列显隐自定义。
