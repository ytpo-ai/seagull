# Requirement: REQ-0258_RUN_DIALOG_BOT_SELECTION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0258 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-2f6cb4be-83da-41f3-9b04-68a98ebff5a2 |
| 状态 | done |
| 创建日期 | 2026-12-22 |
| 最后更新 | 2026-12-22 |

## 2. 需求描述

### 2.1 背景

PLAN-0301 已在后端落地 A 场景派发归属校验（`botMayRunTask` / `assertDispatchAllowed` / `requireBotProjectAuth`），但 Rock 端「执行任务」弹窗的 bot 选择 UI 未同步：当前对所有 bot 一视同仁（仅对「未绑定工具」disable），既未按项目归属过滤，也未展示 bot 的完整信息，且弹窗偏小。

### 2.2 目标

1. 弹窗内**所有 bot 均展示**，但只有「项目专属 bot（属于当前任务项目）+ 全局 bot」可被选择。
2. 其他 bot 为 disabled 状态，并显示不可选原因（未绑定工具 / 其他项目专属）。
3. 「执行任务」弹窗改为大弹窗；bot 选择从下拉 `Menu` 改为弹窗内**长列表**，每行展示 `{bot名}-{bot id}{执行工具}{模型名}{不可用原因}`。

> 约束：任务必绑定项目（无全局任务场景，用户已确认），因此「项目 bot 不可运行全局任务」分支无需单独处理，仍沿用 `botMayRunTask` 语义兜底。

### 2.3 验收条件

- [x] 从需求池领任务打开「执行任务」弹窗，bot 列表展示全部 bot，每行含 bot名-bot id、执行工具、模型名。
- [x] 未绑定执行工具的 bot disabled 且显示「未绑定工具」。
- [x] 归属其他项目的 bot disabled 且显示「其他项目专属」。
- [x] 本项目专属 bot 与全局 bot 可正常点选（selected 高亮），「运行」按钮随所选 bot 启用。
- [x] 弹窗尺寸明显大于默认（约 `min(560px,100%)`），bot 列表过长时内容区可滚动。
- [x] `pnpm run test:gui` / 相关单测全绿；本次新增文案均走 `t()` 本地化 key，无新增硬编码（`verify-client-ui-i18n` 的 8 条报错为改动前既有项，详见开发记录）。

## 3. 技术方案摘要

- 后端（Rock 本地）`rock-tasks` 的 `listBots()` 扩投影：从 `rock-bot-manager` 的 `BotRow` 透出 `no`（工号）、`projectId`/`projectName`、模型展示名。
- 新增纯函数 `botSelectionBlock(bot, taskProjectId)`（`project-token.ts`）判定不可选原因：未绑定工具 → `unbound`；项目归属不匹配 → `other-project`；否则 `undefined`（可选）。
- 前端 `TasksSection.tsx` 把 run 弹窗的 `Menu` 改为弹窗内可滚动单选列表，行内展示工具/模型/不可用原因；Modal 加 `className`/`contentClassName` 放大并滚动。

文件级改动点详见 [PLAN-0301 §5.7](../plan/BOT_PROJECT_PERMISSION_PLAN.md)。

### 影响范围

- **后端**：无（seagull 云端无改动）。
- **Rock 本地**：`rock/packages/rock/rock-tasks` 的 `types.ts`、`index.ts`、`project-token.ts`、`src/client/{TasksSection.tsx,locales.ts,rock-tasks.module.css}`、`tests/{rock-tasks.spec.ts,project-token.spec.ts}`。
- **数据库**：无。
- **API**：`rockTasks.listBots` 返回字段扩展（新增 `no`/`projectId`/`projectName`/`model`/`modelId`，向后兼容）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0258_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 列表项「bot id」展示 `no`（工号，如 B0005），无工号时回退 `id`。
- 「模型名」取 `row.llm.modelName ?? row.llm.model ?? row.modelId`（云端 bot `llm.model` 已优先展示名）。
- 后端 `runTask` 已有的 `assertDispatchAllowed`/`requireBotProjectAuth` 仍保留为最终兜底；本需求仅为 UI 前置过滤，不改变后端校验语义。
