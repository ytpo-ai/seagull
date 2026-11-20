# 工作队列（任务列表 / 看板）UI 描述 — Seagull

> 关联产品文档：`docs/product/features/work-queue/task_list.md`
> 状态：⚠️ 待确认
> 通用规则：`docs/rules/UI.md`（权威）

## 1. 背景与目标

Seagull 管理台的「工作队列」是团队视角的「义务传递」面板：管理者/成员创建需求与任务、指派执行 Bot、跟踪推进、验收。原为单一列表，升级为 **列表 / 看板双视图**，默认看板，让人按进度一屏看全。

## 2. 页面定位与入口

| 项 | 值 |
|---|---|
| 路由 | `/work-queue` |
| 菜单位置 | 侧边栏「任务管理」→「任务队列」 |
| 页面类型 | 列表 + 看板（双视图，默认看板） |
| 权限 | 管理员 / 项目成员（鉴权由网关 + 全局守卫承担，与 skills 一致） |

## 3. 页面结构（自上而下）

```
标题区：标题「任务队列」+ muted 描述 + 「新建」主按钮（右上）
   ↓
视图 Tab：看板（默认）| 列表
   ↓
工具条（两视图共享）：类型筛选（全部/需求/任务）+ 状态筛选 + 搜索 + 排序 + 列显隐（仅看板）
   ↓
主体：
  ├─ 看板：水平滚动 6 栏（任务池 + 5 进度列，栏可勾选显隐）
  └─ 列表：卡片行列表（现状）+ 分页
   ↓
弹层：详情抽屉 / 新建 / 编辑 / 验收 / 阻塞
   ↓
四态：加载 / 空 / 错误（重试）/ 权限
```

## 4. 看板设计（Card Board）

### 4.1 列结构（7 栏）

| 顺序 | 栏 | 内容 | 备注 |
|---|---|---|---|
| 1 | 任务池 | `type=task` 且 `assignee` 空 且 `executorId` 空 | 未分配（负责人与执行者均为空） |
| 2 | 待处理 | `status=pending`（不含任务池） | 需求待规划 / 已分配待执行 |
| 3 | 执行中 | `status=in-progress` | bot 执行中 |
| 4 | Bot 已完成 | `status=bot-completed` | bot 跑完，待人工提交 |
| 5 | 待验收 | `status=awaiting-review` | 已提交审核 |
| 6 | 已完成 | `status=done`（含 `resolution`） | 终态 |

> `blocked` 不进列：卡片原地标红（见 §4.5）。

### 4.2 卡片（工作卡片）

卡片 = 现有 `WorkItemRow` 的信息卡片化：

- 类型标签（需求/任务）+ 状态标签（独立配色，§7）。
- 标题（可点击进入详情）、描述（两行截断）。
- 归属：负责人（`assignee` 显示 name）、执行者（`executorId` 显示 bot name）。
- 截止时间、优先级、标签、技能数。
- 动作按状态 + 权限 gate（沿用现有）：`提交验收`（bot-completed）、`验收通过/继续`（awaiting-review 且为负责人）、`执行`（run）、`阻塞/解除阻塞`、低频操作折叠「更多」。

### 4.3 截止高亮

`dueAt` 距今 < 1 小时 → 卡片 **红边框 + 红色半透明背景**（语义色 `error`，禁硬编码）。前端按当前时间实时判断，随刷新/倒计时更新。

### 4.4 每列分页（更多）

每列默认展示 **20 条**；列底「更多」按钮，点击一次 +20（**按列独立分页**）。列内按 `createdAt` 或 `updatedAt` 排序。

### 4.5 blocked 卡片（原地标红）

不设独立「阻塞」栏：卡片被阻塞后**留在原进度列**，卡片带红「阻塞」标签（红边框 + 红色半透明背景，与截止高亮同属 `error` 语义）；「解除阻塞」后恢复原状态。

> 数据模型（方案 A，已确认）：`blocked` 从 `status` 移除，改为 `isBlocked` 布尔标志 + `blockReason`；`status` 保留进度；阻塞/解阻只翻转 `isBlocked`，不动进度。

### 4.6 列显隐（复选框）

看板工具条提供「列显隐」复选框组（下拉面板），可勾选「展示 / 不展示」各栏（任务池 + 5 进度列）：

- 默认全部展示。
- 隐藏的栏不渲染、不拉取该栏数据（减少请求）。
- 勾选状态前端记忆（localStorage，按用户/浏览器），刷新后保留。

## 5. 列表设计

列表 = 现状卡片行，保持分页（`pageSize=20`）。**状态标签改为 7 态独立配色**（§7），替换当前「多状态共用一个 variant」的映射。

## 6. 详情 / 弹层

沿用现有：`TaskDetailModal`（信息 + 历史 + 回传事件）、`EditTaskModal`、`ReviewModal`（通过/驳回/继续）、`ReasonModal`（阻塞原因）、`CreateTaskModal`（新建/拆解）。

## 7. 视觉与文案规范

### 7.1 状态标签配色（7 态独立，列表 + 看板一致）

| 状态 | 文案 | 语义色 |
|---|---|---|
| pending | 待处理 | 灰 `neutral` |
| in-progress | 执行中 | 蓝 `info` |
| bot-completed | Bot 已完成 | 黄 `warning` |
| awaiting-review | 待验收 | 紫 `violet` |
| blocked | 阻塞 | 红 `error` |
| done | 已完成 | 绿 `success` |
| cancelled | 已取消 | 深灰 `muted` |

> 需扩展 `Badge` 组件（现有 5 个 variant → 补 `violet` / `muted` 等，或改用语义 token），保证 7 态各一色、暗色主题可用（UI.md §5.6：禁硬编码色值）。

## 8. 数据契约（草案，以 requirement 开发文档为准）

- 列表：`GET /work-queue?type=&status=&search=&sortBy=&sortDir=&page=&pageSize=`（现有）。
- 看板（按列拉取）：`GET /work-queue?status=<col>&type=&page=&pageSize=20`，「更多」= 该列 `page+1`。
- 任务池：需后端新增「未分配」筛选（`assignee` 空 且 `executorId` 空），参数名待 requirement 定义（如 `unassigned=true` 或 `pool=true`）。

## 9. 边界与后续

- **本界面负责**：Seagull 侧列表/看板双视图、任务池、截止高亮、状态独立配色。
- **本界面不负责**：拖拽换列；Rock 员工工作台的任务看板（见 `ROCK_TASK_PANEL.md`）。
- **Deferred**：看板拖拽、看板列排序 / 列显隐自定义。
