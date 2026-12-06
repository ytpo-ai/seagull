# Requirement: REQ-0120_BOT_UNBOUND_DEFAULT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0120 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_BOT_MANAGER_UI_ALIGN_PLAN](../plan/ROCK_BOT_MANAGER_UI_ALIGN_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-11-23 |

## 2. 需求描述

### 2.1 背景

Rock 的 bot 在执行后端上一直是「隐式默认 codex」：新建表单默认 `tool.toolType = 'codex'`，`RockBotController.resolveBinding` 在无绑定时回退 `codex`，`SeagullIdentityService.toolBindingOf` 用 `defaultToolType = 'codex'` 兜底。结果是 UI 无法表达「尚未绑定」，用户也无法判断一个 bot 是否真的配置过执行器。

### 2.2 目标

- bot 默认不绑定执行后端；`BotDefinition.tool`、`BotRow.tool`、`BotDeploymentRow.toolType`、`TaskBot.toolType` 允许缺省。
- 「未绑定」是一个可见、可操作的状态（卡片与详情页显示「待绑定」并提供绑定入口）。
- 未绑定 bot 的调试/部署/云端任务运行给出明确、可本地化的失败原因，而不是静默走 codex。
- 显式配置（`bindings` / `defaultToolType` / 手动绑定）继续保持原有行为。

### 2.3 验收条件

- [x] 新建 bot 未选择执行工具时，落盘记录不含 `tool` 字段。
- [x] 未绑定 bot 的 `testBot` / `deployBot` 抛 `rockBots/unbound`，消息说明需先绑定。
- [x] 未绑定 bot 在 `listDeployableBots` 中 `deployable = false`。
- [x] `seagull-identity.toolBindingOf` 在既无本地 bot 绑定、又无静态绑定、也无 `defaultToolType` 时返回 `undefined`。
- [x] `rock-tasks.runTask` 对未绑定 bot 在调用网关前拒绝，并返回 `rockTasks/launchFailed`。
- [x] 已显式绑定 `codex` 的历史记录行为不变。

## 3. 技术方案摘要

| 位置 | 变更 |
|------|------|
| `@rock/rock-bot-manager` `types.ts` | `BotDefinition.tool?`、`BotRow.tool?`、`BotDeploymentRow.toolType?`；新增错误码 `rockBots/unbound` |
| `service.ts` | `normalizeTool` 允许缺省，仅在提供时校验非空 |
| `unify.ts` | `bindingOf` 返回 `string \| undefined`；未绑定时行内省略 `tool`；`resolveBotToolType` 对未绑定本地 bot 返回 `undefined` |
| `index.ts` | `resolveBinding` 去掉 `?? 'codex'`；`resolveDebugBot` 改为 `DebugResolution`（`ok` / `unbound` / `unknown`）；`testBot` / `deployBot` 分别报 `unbound`；`requireDeployBot` 统一部署前置校验 |
| `@rock/seagull-identity` | `toolBindingOf` 返回 `ToolType \| undefined`；`defaultToolType` 改为可选（不再有默认值）；配置 schema 中 `bot.tool` 可选 |
| `@rock/rock-tasks` | `TaskBot.toolType?`；`runTask` 前置校验；执行对话框对未绑定 bot 置灰并标注「待绑定」 |

### 影响范围

- **后端**：Rock Host 侧（`rock-bot-manager` / `seagull-identity` / `rock-tasks`）。
- **前端**：`rock-bot-manager` 卡片与表单、`rock-tasks` 执行对话框。
- **数据库**：无（JSON 文件）。已有记录不迁移、不清空。
- **API**：Remote 字段转可选；新增错误码。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| 见 [REQ-0121 开发记录](../development/REQ-0121_DEVELOPMENT.md)（同批开发，合并记录） | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `resolveDebugBot` 现在能区分「id 不存在」与「存在但未绑定」，因此部署列表里未绑定 bot 显示「待绑定」而不是直接消失。
- `tool-preset.ts` 的 `?? 'rock-codex'` 仍保留，仅用于**未知工具类型**的兜底；未绑定路径已被前置拦截，不会走到 preset 解析。
