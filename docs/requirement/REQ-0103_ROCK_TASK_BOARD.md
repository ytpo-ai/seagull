# REQ-0102：Rock 任务看板

> 全局编号：REQ-0103
> 状态：in-review
> 所属 Plan：[TASK_MANAGEMENT_BOARD_PLAN](../plan/TASK_MANAGEMENT_BOARD_PLAN.md)
> 所属 Feature：[WORK_QUEUE](../feature/WORK_QUEUE.md)
> UI 描述：[ui/ROCK_TASK_PANEL.md](../product/ui/ROCK_TASK_PANEL.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0103 |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 需求背景

Rock 员工工作台的「Work Queue」任务面板原为按状态分组的列表 + 「当前任务/历史任务」两个 tab。产品定稿：改为**纯看板**，`done` 并入看板列，去掉 current/history tab。

## 2. 需求目标

1. **纯看板**：`rock-tasks` `TasksSection.tsx` 去掉列表与 current/history tab，改为 6 列看板（任务池 + `pending`/`in-progress`/`bot-completed`/`awaiting-review`/`done`）。
2. **列显隐**：复选框组（同 Seagull），locale 双语。
3. **状态配色**：与 Seagull 一致（`bot-completed` 黄、`awaiting-review` 紫等）。
4. **截止 <1h**：卡片红边框 + 红半透明背景。
5. **blocked 原地标红**：依赖 REQ-0101。

## 3. 验收条件

- [ ] Rock 面板为纯看板，无列表、无「当前任务/历史任务」tab。
- [ ] 6 列分列正确，`done` 在看板末列。
- [ ] 列显隐、状态配色、截止红框生效。
- [ ] 文案 locale 双语（en/zh 字典），无硬编码。
- [ ] vitest / typecheck / oxlint 通过。

## 4. 影响范围

| 层次 | 模块 |
|------|------|
| Rock 客户端 | `workspace/rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` |
| Rock 文案 | `.../client/locales.ts` |
| Rock 状态 | `.../client/status.ts` |
| Rock 组件 | 复用 `@deepseek-ai/dsh-client-ui-primitives` + `--dsw-*` token |

## 5. 交付物与追溯

- Development：[REQ-0103_DEVELOPMENT](../development/REQ-0103_DEVELOPMENT.md)
- Fix：无
