# 工作队列（任务列表 / 看板）产品设计

> 所属 1 级模块：`work-queue`
> 状态：⚠️ 待确认（2026-11-20 看板形态定稿，待 review）
> 关联：`DECISIONS.md`（D-028 / D-029 / D-030）· `ENUMS_AND_STATES.md` §12 · `docs/feature/WORK_QUEUE.md` · UI 描述 `docs/product/ui/WORK_QUEUE.md`（Seagull）· `docs/product/ui/ROCK_TASK_PANEL.md`（Rock）

## 1. 定位

工作队列（Work Queue）承载多 agent 协作的「义务传递」：**一个队列、两种条目**（需求 `requirement` + 任务 `task`）。界面以 **看板（默认）** + **列表** 两种形态承载同一份队列数据，看板按「当前进度」分列，让团队一眼看清每个工作项的推进位置与待办。

## 2. 确定性事实

| 事实 | 权威取值 | 来源 | 状态 |
|---|---|---|---|
| work item type | `requirement / task` | D-030 | ✅ |
| work item status | `pending / in-progress / bot-completed / awaiting-review / done / cancelled`（6 态） | ENUMS §12 | ✅ |
| work item blocked | `isBlocked: boolean` + `blockReason?: string`（非 status，方案 A） | 2026-11-20 确认 | ✅ |
| 默认展示形态 | 看板；Seagull 双 tab（看板默认 / 列表），Rock 只看板 | 2026-11-20 确认 | ✅ |
| 看板列 | `任务池 → 待处理(pending) → 执行中(in-progress) → Bot 已完成(bot-completed) → 待验收(awaiting-review) → 已完成(done)` | 2026-11-20 确认 | ✅ |
| 任务池定义 | `type=task` 且 `assignee` 空 且 `executorId` 空（既未分配给人、也未分配给 bot） | 2026-11-20 确认 | ✅ |
| blocked 呈现 | 卡片**原地标红**（不设独立阻塞栏）；`blocked` 移出 status，改为 `isBlocked` 标志 + `blockReason` | 2026-11-20 确认 | ✅ |
| 每列分页 | 每列默认 20 条，列底「更多」按钮每次 +20（按列独立分页） | 2026-11-20 确认 | ✅ |
| 截止高亮 | 截止时间 < 1 小时：卡片红边框 + 红色半透明背景 | 2026-11-20 确认 | ✅ |
| 状态配色 | 7 态各自独立颜色（列表 + 看板一致）；`bot-completed` 为黄色 | 2026-11-20 确认 | ✅ |
| 列显隐 | 看板支持复选框勾选「展示 / 不展示」各栏（默认全展示） | 2026-11-20 确认 | ✅ |
| Rock 面板结构 | 只看板；`done` 并入看板 `done` 列，去掉「当前任务 / 历史任务」tab | 2026-11-20 确认 | ✅ |
| 拖拽换列 | **不做**；状态流转靠卡片动作按钮（领取/执行/提交/验收/继续/阻塞） | 2026-11-20 确认 | ✅ |

## 3. 状态机 / 流转

（见 `ENUMS_AND_STATES.md` §12）统一状态机：

```
pending → in-progress → bot-completed → awaiting-review → done
                                    └── continue → in-progress
done 子结果：resolution = accepted / rejected
cancelled：软删除终态（默认列表/看板均不展示）
blocked：非状态，isBlocked 标志（叠加在任意进度状态上，卡片原地标红）
```

看板列即该主链的投影：`blocked` 为卡片原地标红（旁路标志，非独立列）；`cancelled` 不展示（列表可筛选查看）。

> 数据模型（方案 A，已确认）：`blocked` 从 `status` 枚举移除，改为 `isBlocked` 布尔标志 + `blockReason`；`status` 保留进度；阻塞/解阻只翻转 `isBlocked`，不动进度。

## 4. 边界与不做的事

- **本功能负责**：队列数据的看板/列表展示、按进度分列、任务池（未分配）、截止高亮、状态独立配色、卡片动作（领取/执行/提交/验收/继续/阻塞/解除阻塞）。
- **本功能不负责**：
  - 卡片**拖拽换列**（2026-11-20 确认不做）。
  - 任务分发规则 / 认领模型（→ `distribution.md`、`connector/seat_claim`）。
  - 内部 agent 执行的另一套 `agent task` 状态（`queued/running/succeeded/...`，ENUMS §12 ⚠️，与 work item 是两套）。

## 5. 关联

- feature 文档：`docs/feature/WORK_QUEUE.md`
- UI 描述：`docs/product/ui/WORK_QUEUE.md`（Seagull）· `docs/product/ui/ROCK_TASK_PANEL.md`（Rock）
- 决策：D-028（完成 = 验收人接受）· D-029（管理端点）· D-030（一个队列、两种条目）
- 上下游：任务分发 `distribution.md` · 评价/Skill 闭环 · Connector（Rock 员工工作台）
