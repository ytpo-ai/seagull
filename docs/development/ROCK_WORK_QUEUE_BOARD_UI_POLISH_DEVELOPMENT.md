# Development: ROCK_WORK_QUEUE_BOARD_UI_POLISH_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | —（小范围 UI 优化，未新建 REQ；承接 [REQ-0107 Rock 工作队列 UI 复刻](../requirement/REQ-0107_ROCK_WORK_QUEUE_UI_REPLICA.md)） |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（工作队列） |
| 所属 Plan | —（按用户要求跳过 plan 落盘，直接改） |
| OpenCode Session | — |
| 开发日期 | 2026-11-22 |
| 状态 | 已完成 |

## 2. 实现摘要

对 Rock 员工工作台「工作队列」面板（`rock-tasks` 客户端）的看板做一轮视觉/布局收敛：

1. 看板卡片宽度统一为 300px，卡片标题 / 负责人 / 执行 Bot / 项目文字缩小并对齐列表视图字号。
2. 看板列标题文字缩小。
3. 看板模式「列显隐」下拉加宽，并禁止选项换行。
4. 看板高度改为 100% 填满右侧内容区（原 `max-height: calc(100vh - 220px)` 只占约 80% 高度）。
5. 去掉看板卡片 footer 中冗余的「详情」按钮（标题点击进详情入口保留）。

提交：`d3df21e406`（主要改动）、`34950cc243`（去底部 padding），分支 `rock/connector-client`。

## 3. 代码改动点

### 前端

| 文件 | 改动说明 |
|------|----------|
| `workspace/rock/packages/rock/rock-tasks/src/client/rock-tasks.module.css` | `.boardColumn` 256→300px、`max-height:calc(100vh-220px)` → `height:100%; min-height:0`；`.cardTitle` → `font-size:0.85em; font-weight:500`；`.cardField` 0.85→0.75em；`.statusTitle` 加 `font-size:0.85em`；`.root`/`.board` 加 `flex:1; min-height:0`、`.root` 底部 padding 去 0；`.boardColumnBody` 加 `flex:1`；`.boardColumnCollapsed` 加 `height:auto`；`.columnMenuPanel` 加 `width:max-content; min-width:160px`；新增 `.columnCheckbox{white-space:nowrap}` |
| `workspace/rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` | `BoardCard` footer 删除「详情」按钮；列显隐 `Checkbox` 传 `className={css.columnCheckbox}` |

### 后端 / 数据库 / Schema

无改动。

## 4. 验证结果

- [x] 单元测试通过（`vitest run packages/rock/rock-tasks/tests`，16/16）
- [x] Lint / TypeCheck 通过（`oxlint` 0 warnings / 0 errors；`tsc -b packages/rock/rock-tasks/tsconfig.client.json` 通过）
- [x] 功能验证通过（看板列 300px、列高填满内容区、列显隐下拉无换行、卡片无底部「详情」按钮）
- 验证说明：纯前端 CSS + 少量 JSX 改动，未触及后端/API/DB，无回归面。

## 5. 踩坑记录

- **看板 100% 高度**：`height:100%` 依赖整条 flex 链（`.frame → .centerCol → .mainPanel → .root → .board`）逐层 `flex:1` + `min-height:0` 才具备确定高度；折叠列需 `height:auto` 覆盖，否则会随列一起拉高。
- **列显隐下拉换行**：`.columnMenuPanel` 是 `position:absolute; right:0`，其 shrink-to-fit 宽度被定位容器（按钮宽度）约束，长列名（如「Bot 已完成 / Awaiting review」）因此换行；用 `width:max-content; min-width:160px` + 选项 `white-space:nowrap` 修复。
- **底部留白**：工作队列面板根容器 `padding:24px` 含底部 24px，看板填满高度后仍在底部留白，改为 `padding:24px 24px 0`（保留横向滚动条的 8px 间距）。

## 6. 关联 Fix

（暂无）
