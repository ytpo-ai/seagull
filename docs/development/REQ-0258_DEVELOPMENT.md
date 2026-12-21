# Development: REQ-0258_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0258_DEVELOPMENT |
| 关联 Requirement | [REQ-0258](../requirement/REQ-0258_RUN_DIALOG_BOT_SELECTION.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | opencode |
| Agent Session | ses_d6582e051ffeRBs3TchbvYbglE |
| 开发日期 | 2026-12-22 |
| 状态 | 已完成 |

## 2. 实现摘要

Rock 端「执行任务」弹窗 bot 选择补齐 UI 层项目/全局过滤与信息展示：仅「项目专属（本项目）+ 全局」bot 可选，其余 disabled 并显示不可选原因；弹窗放大为约 `min(560px,100%)`，bot 选择从下拉 `Menu` 改为弹窗内可滚动单选列表，每行展示 `{bot名}-{bot id}{执行工具}{模型名}{不可用原因}`。

核心思路：后端 `runTask` 已有的 `assertDispatchAllowed`/`requireBotProjectAuth` 校验保持不变，仅补 UI 前置过滤。`listBots()` 从 `rock-bot-manager` 的 `BotRow` 透出 `no`（工号）/`projectId`/`projectName`/模型展示名；新增纯函数 `botSelectionBlock(bot, taskProjectId)` 判定不可选原因（未绑定工具→`unbound`、项目归属不匹配→`other-project`、否则可选）；前端 run 弹窗改用 `<ul role="listbox">` 列表渲染全部 bot。

## 3. 代码改动点

### Rock（rock 仓库，提交 af8215469c）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-tasks/src/types.ts` | `TaskBot` 增 `no?`/`projectId?`/`projectName?`/`model?`/`modelId?` |
| `packages/rock/rock-tasks/src/index.ts` | 新增导出纯函数 `botRowToTaskBot(row: BotRow): TaskBot`（投影工号/项目/模型展示名，模型名取 `llm.modelName ?? llm.model ?? modelId`）；`listBots()` 改为 `bots.listBotsUnified()` + `rows.map(botRowToTaskBot)`；补充导出 `botSelectionBlock` + `type BotSelectionBlock` |
| `packages/rock/rock-tasks/src/project-token.ts` | 新增纯函数 `botSelectionBlock(bot, taskProjectId)`（`toolType===undefined → 'unbound'`；`!botMayRunTask → 'other-project'`；否则 `undefined`）+ `type BotSelectionBlock` |
| `packages/rock/rock-tasks/src/client/TasksSection.tsx` | run 弹窗 `Menu`/`botMenu` 改为弹窗内 `<ul role="listbox">` 单选列表，每行 `<button role="option" disabled={reason!==undefined}>` 展示 `{name}-{no ?? id}` + `Tag(工具)` + 模型名 + 不可用原因 `Tag`；Modal 加 `className={css.runModal}` `contentClassName={css.runModalContent}` |
| `packages/rock/rock-tasks/src/client/locales.ts` | 增 `run.reason.unbound`（未绑定工具 / No execution tool）、`run.reason.otherProject`（其他项目专属 / Other project only） |
| `packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 增 `.runModal`/`.runModalContent`/`.botList`/`.botRow`/`.botRowSelected`/`.botRowDisabled`/`.botRowIdentity`/`.botRowModel`/`.botRowBlock` |
| `packages/rock/rock-tasks/tsconfig.client.json` | `include` 增 `src/project-token.ts`，使客户端编译面可复用宿主纯函数 `botSelectionBlock` |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-tasks/tests/rock-tasks.spec.ts` | 新增 `botRowToTaskBot` 投影用例（稳定字段 / 全字段 / 模型名回退 `llm.model`→`modelId`） |
| `packages/rock/rock-tasks/tests/project-token.spec.ts` | 新增 `botSelectionBlock` 三分支用例（unbound / other-project / 可选） |

### 前端 / 数据库 / 后端（seagull 云端）

无。

## 4. 验证结果

- [x] 单元测试通过：`rock-tasks` 4 文件 / 32 用例全绿（`dispatch.spec.ts`/`project-token.spec.ts`/`rock-tasks.spec.ts`/`work-records.spec.ts`）。
- [x] TypeCheck 通过：`tsc -b rock-tasks/tsconfig.json rock-tasks/tsconfig.client.json`。
- [x] Lint 通过：`oxlint` 无告警；`git diff --cached --check` 无空白问题（lefthook pre-commit 全过）。
- [x] 功能验证：run 弹窗 bot 列表展示全量 bot，未绑定工具 / 其他项目专属 bot disabled 并显示原因，本项目专属 + 全局 bot 可点选，弹窗放大且列表可滚动。
- 备注：`verify-client-ui-i18n` 仍报 8 条硬编码文案，均为本需求改动**之前**已存在的既有项（`RockBrandName.tsx` "Rock"、`rock-project-manager/filter.ts` "projects/"、`TasksSection.tsx` `TOOL_TYPE_LABELS` 6 项执行器名），非本次引入；本次新增文案全部走 `t()` 本地化 key，无新增硬编码。

## 5. 踩坑记录

- 客户端 TS 编译面默认不含宿主源码：`botSelectionBlock` 在 `src/project-token.ts`（宿主面），`TasksSection.tsx`（客户端面）跨面 `import '../project-token.ts'` 需把该文件加入 `tsconfig.client.json` 的 `include`，否则 typecheck 报「文件不在工程中」。选择共享纯函数而非客户端内联复制，避免判定逻辑分叉。
- `exactOptionalPropertyTypes` 下，Modal 的 `className`/`contentClassName` 不能传 `string | undefined`，需 `?? ''` 兜底。
- `botRowToTaskBot` 对 `no`/`projectId`/`projectName`/`model`/`modelId` 采用「空值省略」投影（对齐 `TaskBot` 的可选字段语义），与 §5.7 的 `?? ''` 表述等价但更精确，避免空字符串污染展示。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
