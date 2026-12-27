# Plan: ROCK_WORKFLOW_CONFIG_DRAWER_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0312 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-ccbf93dd-0e52-4fdd-8b81-e42f4c649b6c |
| 状态 | draft |
| 优先级 | medium |
| 创建日期 | 2026-12-27 |

## 2. 背景

专属助理的「MCP 部署开关」「自动派发任务开关」目前放在 `rock-bot-manager` 的 Bot 详情抽屉（`BotDetailDrawer` 的「专属助理」区块）。从功能定位看，它们属于**工作流程配置**，不应挂在「专属助理详情」里；且派发相关的 4 项参数（重派上限 / 每轮派发数 / 每 bot 并发上限 / 轮询间隔）目前要么硬编码（「会话≤3」），要么只能在 `cordis.yml` 里配（`orchestrationIntervalMs`），无法在界面调整。需要把工作流程配置收敛到「工作」看板，用一个「配置」按钮打开抽屉统一管理。

## 3. 目标

1. 从 `BotDetailDrawer` 移除「MCP 部署」「自动派发」两个开关及其接线。
2. 「工作」看板（`rock-tasks` 的 `TasksSection`）工具栏新增「配置」按钮，打开配置抽屉。
3. 抽屉内 6 项可配：MCP 部署开关、是否自动派发任务开关、可重复派发次数、每次最多派发任务数、每个 bot 最多可同时执行任务数、任务派发循环间隔时间。
4. 配置持久化到 `.rock/assistant.json`（扩展结构）并运行时生效：轮询间隔动态重启定时器，派发上限注入派发 prompt。

## 4. 执行步骤

1. `rock-tasks` 新增 `WorkflowConfig` 状态模型 + 持久化 + Remote `getWorkflowConfig` / `setWorkflowConfig`。
2. `rock-tasks` 编排接线：轮询间隔动态化、每轮派发数封顶、单任务重派上限、每 bot 并发上限注入派发 prompt。
3. `rock-tasks` 客户端：新增 `WorkflowConfigDrawer` + 工具栏「配置」按钮 + i18n 文案。
4. `rock-bot-manager`：移除详情抽屉的「专属助理」控制区块及对应 Remote/状态/类型。
5. 单测 + `typecheck` + `verify-client-ui-i18n` 校验，提交到 `PLAN-0312` 分支。

## 5. 文件级实施指导

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `rock/packages/rock/rock-tasks/src/types.ts` | 新增 `WorkflowConfig`；`DispatchSkipReason` 增 `'retry-limit'` | `interface WorkflowConfig { mcpEnabled: boolean; autoAssignEnabled: boolean; repeatDispatchLimit: number; maxDispatchPerRound: number; maxConcurrentPerBot: number; dispatchIntervalMs: number }` | 类型编译通过 |
| `rock/packages/rock/rock-tasks/src/index.ts` | 用 `workflowConfig: WorkflowConfig` 替换 `autoAssignEnabled` 字段；`loadAssistantState`/`saveAssistantState` 读写完整配置（旧文件仅含 `autoAssignEnabled` 时按默认值迁移）；Remote 改为 `getWorkflowConfig()` / `setWorkflowConfig(patch: Partial<WorkflowConfig>)`；`mcpEnabled` 读写委托 `rockLlmAdapter.isMcpEnabled()/setMcpEnabled()` | `setWorkflowConfig` 开启 `autoAssignEnabled` 前校验 `mcpEnabled`；关闭 `mcpEnabled` 时联动关闭 `autoAssignEnabled`；返回完整 `WorkflowConfig` | 配置持久化、重启保留；开关联动正确 |
| `rock/packages/rock/rock-tasks/src/index.ts` | 编排定时器抽成可重启的 `restartOrchestrationTimer()`；`pollOrchestration` 的候选列表按 `maxDispatchPerRound` 封顶、按 `repeatDispatchLimit` 过滤已达上限的任务并写 `task.skip( reason:'retry-limit' )`；派发 prompt 注入 `maxConcurrentPerBot`/`maxDispatchPerRound`/`repeatDispatchLimit` | 轮询间隔改为读 `workflowConfig.dispatchIntervalMs`，改动后清旧定时器重建 | 改间隔即时生效；每轮派发数不超过上限；重派达到上限不再派发 |
| `rock/packages/rock/rock-tasks/src/orchestration.ts` | `buildDispatchPrompt(snapshot, config)` 增注入配置值；抽一个纯函数 `selectDispatchCandidates(tasks, { maxDispatchPerRound, repeatDispatchLimit, attemptCounts })`（或等价过滤） | prompt 文本追加「每 bot 并发上限 / 每轮派发数 / 重派上限」段落 | 单测覆盖 prompt 含配置值、候选过滤 |
| `rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` | 工具栏 `toolbarSecondary` 增「配置」按钮；`TasksSectionInjected.remote` 增 `getWorkflowConfig()` / `setWorkflowConfig(patch)`；渲染 `WorkflowConfigDrawer` | `getWorkflowConfig(): Promise<RemoteResult<WorkflowConfig>>` | 点「配置」打开抽屉 |
| `rock/packages/rock/rock-tasks/src/client/WorkflowConfigDrawer.tsx`（新增） | 6 项表单：两个 `Switch`（MCP 部署、自动派发）+ 4 个数字/时长输入；自动派发开关在 MCP 关闭时禁用并提示；保存调 `setWorkflowConfig` | props `{ t, config, busy, onSave, onClose }`；`dispatchIntervalMs` 以秒展示/编辑 | 6 项可编辑、校验与联动正确 |
| `rock/packages/rock/rock-tasks/src/client/locales.ts` | `en`/`zh` 增配置抽屉与 6 项文案 | 键如 `config.title` / `config.mcp` / `config.autoAssign` / `config.repeatLimit` / `config.maxPerRound` / `config.maxConcurrent` / `config.interval` / `config.intervalUnit` | `verify-client-ui-i18n` 通过、中英齐全 |
| `rock/packages/rock/rock-bot-manager/src/client/BotDetailDrawer.tsx` | 删除 `!supportsTools(bot)` 的「专属助理」区块（原 `assistant.mcp`/`assistant.autoAssign` 两个 Switch）；删除 `mcpEnabled`/`autoAssignEnabled`/`controlBusy`/`onToggleMcp`/`onToggleAutoAssign` 相关 props | — | 详情抽屉不再出现助理控制开关 |
| `rock/packages/rock/rock-bot-manager/src/client/RockBotManagerSection.tsx` | 删除 `assistantControl`/`controlBusy`/`pendingMcpToggle` 状态、`toggleMcp`/`applyMcp`/`confirmMcpToggle`/`toggleAutoAssign`、`pendingMcpToggle` 确认弹窗、传入 `BotDetailDrawer` 的助理控制 props、`RockBotManagerSectionInjected.remote` 的 3 个助理控制方法 | — | bot 管理面板无残留引用 |
| `rock/packages/rock/rock-bot-manager/src/index.ts` + `src/types.ts` | 删除 `getAssistantControl`/`setAssistantMcpEnabled`/`setAutoAssignEnabled` 三个 Remote 与 `AssistantControlState` 类型（若 `rockLlmAdapterControl`/`rockTasksControl` 仅此使用一并删除） | — | `rock-bot-manager` 单测通过、无未用导出 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0276 | Rock 工作流程配置抽屉（迁移 MCP/自动派发开关 + 新增 4 项派发参数 + 编排接线 + prompt 注入） | [链接](../requirement/REQ-0276_ROCK_WORKFLOW_CONFIG_DRAWER.md) | draft |

## 7. 关键影响点

- **前端**：`rock-tasks` 的「工作」面板新增配置抽屉；`rock-bot-manager` 详情抽屉移除助理控制区块。
- **后端/运行时**：`rock-tasks` 编排轮询器参数可配（间隔动态重启、每轮派发封顶、重派上限、并发上限）。
- **API**：`rock-tasks` Remote 新增 `getWorkflowConfig` / `setWorkflowConfig`，收敛并替代原 `getAutoAssignEnabled` / `setAutoAssignEnabled`；`rock-bot-manager` Remote 删除 3 个助理控制方法。
- **数据库**：无云端 schema 变更（配置落在 Rock 本地 `.rock/assistant.json`）。

## 8. 风险与依赖

- 「每 bot 并发上限」仅 Rock 派发侧生效（选 bot 时按 `activeSessions < N` 过滤）；云端后端写死的「会话≤3」硬约束保留为兜底，若配置值 > 3，实际仍受云端 3 封顶。已与用户确认采用该口径。
- 「可重复派发次数」语义为「单个任务最大重派次数」，达到上限后 Rock 停止自动派发并写 `dispatch.skip( reason:'retry-limit' )`，任务留在 `pending` 转人工；「标记阻塞（isBlocked）」需云端 block 通道，本需求不覆盖。
- 派发 skill `rock-task-dispatch.md`（云端 seed，`app/data/seed/skills/`）现仍写死「会话≤3」，本次通过 prompt 注入覆盖；skill 文案对齐（上限改引用注入配置）作为后续项。
- `dispatchIntervalMs` 由 `cordis.yml` 的 `orchestrationIntervalMs` 迁移到界面配置，需保留 `orchestrationIntervalMs` 作为初始默认值、界面值优先。

## 9. 备注

- 配置作用域为员工级全局（一套配置作用于该员工可见的所有 bot / 任务）。
- 分支：`PLAN-0312/feat/rock-workflow-config-drawer`（seagull 仓库承载 plan/requirement 文档；rock 仓库由执行 agent 复用同名分支落地代码）。
