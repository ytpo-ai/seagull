# 开发记录：REQ-0103（Rock 任务看板）

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0103_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

Rock 员工工作台「Work Queue」由「当前任务 / 历史任务」双 tab 列表改为**纯看板**（6 列：任务池 + 5 进度列），`done` 并入看板列、去掉历史 tab；支持列显隐、每列 20 条「更多」、截止 <1h / blocked 红框、状态独立配色（新增 violet）。

## 2. 代码改动点

### workspace/rock

| 文件 | 改动 |
|---|---|
| `packages/rock/rock-tasks/src/client/TasksSection.tsx` | 纯看板（去 tab / 历史）；`boardColumns` 分组（任务池 + 5 状态列）+ 列显隐 `Checkbox` + 每列 `slice(0, limit)`「更多」+ due / isBlocked 红框；`statusTone` awaiting-review → violet |
| `packages/rock/rock-tasks/src/client/locales.ts` | 增 `tasks.pool` / `tasks.columns` / `tasks.more`（en/zh） |
| `packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 增 `.board` / `.boardColumn` / `.boardColumnBody` / `.cardDanger` / `.columnMenu*` |
| `packages/rock/rock-tasks/src/types.ts` | `TaskSummary` 增 `isBlocked` / `blockReason` |
| `packages/client/ui-primitives/src/Tag.tsx` / `Tag.module.css` | `TagTone` 增 `violet`（复用 `--dsw-alias-state-done-primary` 紫色 token） |

> Seagull 后端 `connector-gateway.service.ts` 的 `toTaskDto` 透传 `isBlocked`/`blockReason` 已含在 REQ-0101。

## 3. 关键设计决策

1. **纯看板**：去掉 current/history tab，`done` 作为看板末列（`BOARD_STATUSES`）。
2. **violet 状态色**：Rock `Tag` 原语仅有 success/info/warning/danger/neutral 等，为满足「awaiting-review 紫色」新增 `violet` 变体（复用 state-done 的 violet token）。
3. **每列「更多」**：Rock 走 `listForEmployee` 全量客户端分组，每列 `slice(0, limit)`（默认 20），`showMore` 每次 +20。

## 4. 验证

- Rock `rock-tasks` client/server + `rock-bot-manager` typecheck 通过；vitest 35 passed；oxlint 0 warning / 0 error。

## 5. 踩坑记录

- **`TagTone` 新增 violet 后需重建 `ui-primitives` 的 `lib/types`**：消费方 `tsc --noEmit` 走 `paths` 到 `src`，但 `references` 项目会读到旧 `.d.ts`，出现 `'violet' is not assignable to 'TagTone'`；执行 `tsc -b packages/client/ui-primitives/tsconfig.json` 重建后通过。
- **oxlint `arrow-parens`**：`(x) => (expr)` 单参无花括号体需写 `x => (expr)`；`(x) => { ... }` 花括号体保留括号。
