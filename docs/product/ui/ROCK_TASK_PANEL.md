# Rock 任务面板 UI 描述（看板）

> 关联产品文档：`docs/product/CONNECTOR_CLIENT_AND_GATEWAY.md`（Rock 员工工作台）· `docs/product/TASK_LIST.md`
> 状态：⚠️ 待确认
> 通用规则：`workspace/rock/docs/rules/UI.md`（Rock 侧权威）· `docs/rules/UI.md`

## 1. 背景与目标

Rock 员工工作台的「Work Queue」任务面板展示「归属该员工」的工作队列条目（认领 bot ∪ 专属助理，或负责人为本人且未分配执行者）。原为按状态分组的列表，升级为 **纯看板**（去掉列表形态），按进度分列，员工一眼看清自己 bot 的任务推进与待办。

## 2. 页面定位与入口

| 项 | 值 |
|---|---|
| 位置 | Rock 工作台「Work Queue」面板（`rock-tasks` 客户端） |
| 页面类型 | 看板（纯看板，无列表） |
| 权限 | 员工级（`GET /v1/connectors/gateway/tasks?employeeId=` 归属范围） |

## 3. 页面结构（自上而下）

```
工具条：搜索 + 刷新 + 列显隐（复选框）
   ↓
看板（水平滚动，栏可勾选显隐）：
  任务池 → 待处理 → 执行中 → Bot 已完成 → 待验收 → 已完成(done)
   ↓
每列：列头（状态标签 + 计数）→ 卡片 → 「更多」按钮（+20）
   ↓
四态：加载 / 空 / 错误 / 权限
```

## 4. 看板设计

列结构、任务池定义、卡片信息、截止红框、每列「更多」（+20）均与 Seagull 一致（见 `WORK_QUEUE.md` §4），差异点：

| 项 | Seagull | Rock |
|---|---|---|
| 视图 | 列表 + 看板双 tab | **纯看板** |
| 已完成 done | 看板第 6 列 | 看板第 6 列（并入看板，去掉「当前任务 / 历史任务」tab） |
| 语言 | 中文 | 中/英双语（locale 字典 `t()`） |

## 5. 卡片动作

对应现有 gateway 端点（越权 bot 抛 403）：

- `执行 run`：任务池 / 待处理 / 阻塞 / Bot 已完成（可重新执行）。
- `提交验收 submit`：Bot 已完成。
- `继续 continue`：待验收。
- 详情 / 工作记录：`records.open`（现有）。

### 5.1 任务详情抽屉

- **形态**：右侧抽屉（复用 BotDetailDrawer 的 headless Modal 模式），宽 `min(50vw, 100vw)`，全高、顶部对齐 frame chrome top，内容区可滚动；自定义 header 展示任务编号（缺失回退标题/ID）与关闭按钮；header 下为「基础信息 / 状态跟踪」双 tab。
- **基础信息 tab**：顶部徽标（类型/状态/阻塞/验收结果）→ 字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签/截止(有值显示)/阻塞原因(阻塞时显示)）→ 任务标题 → 描述 → 技能 → **完成备注**；不展示「创建时间」；**不提供执行会话区块**。
- **完成备注**：取 history 中最近一条 `action === 'bot-completed'` 且非空 `note` 的记录（口径同 MCP `task.get` 的 `completionNote`），无则不渲染。
- **状态跟踪 tab**：3 列「操作｜操作后状态｜时间」，不展示 `from`/`to`（解析时忽略旧数据中的 `from`/`to`）；备注 `note` 以整行子行显示在对应操作行下方，无备注不渲染；操作后状态优先取 `history.status`，旧数据缺 `status` 时按 `action` 推断。

## 6. 视觉与文案规范

- 状态标签 7 态独立配色，与 Seagull §7.1 一致（`bot-completed` 黄色、`awaiting-review` 紫色等）。
- 列显隐：复选框组（下拉面板），默认全展示，隐藏栏不渲染/不拉取，勾选状态前端记忆；实现与 Seagull §4.6 一致。
- 文案 locale-owned：状态/动作/空态文案走 `rock-tasks` 的 `en`/`zh` 字典与 `t()`，禁止硬编码。
- 复用 Rock 的 UI 原语（`@deepseek-ai/dsh-client-ui-primitives` + `--dsw-*` token），禁硬编码色值。

## 7. 数据契约（草案，以 requirement 开发文档为准）

- 现有：`GET /v1/connectors/gateway/tasks?employeeId=`（返回活跃条目）。
- 看板按列拉取 / 任务池「未分配」筛选：需后端新增参数（同 Seagull §8），待 requirement 定义。

## 8. 边界与后续

- **本界面负责**：Rock 员工工作台任务看板（纯看板 + 卡片动作 + 截止高亮 + 状态配色）。
- **本界面不负责**：Seagull 管理台看板（`WORK_QUEUE.md`）；拖拽换列。
- **Deferred**：拖拽。
