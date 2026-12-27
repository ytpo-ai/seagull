# Development: REQ-0276_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0276_DEVELOPMENT |
| 关联 Requirement | [REQ-0276](../requirement/REQ-0276_ROCK_WORKFLOW_CONFIG_DRAWER.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_WORKFLOW_CONFIG_DRAWER_PLAN](../plan/ROCK_WORKFLOW_CONFIG_DRAWER_PLAN.md)（PLAN-0312） |
| 所属项目 | Rock |
| Agent Name | opencode |
| Agent Session | ses_d47628e42ffeIvLJPV7mfVu99I |
| 开发日期 | 2026-12-28 |
| 状态 | 已完成 |

## 2. 实现摘要

把「MCP 部署」「自动派发」两个开关从 Rock Bot 详情抽屉迁移到「工作」看板，新增「配置」按钮与 `WorkflowConfigDrawer`，统一管理 6 项工作流程配置（`mcpEnabled` / `autoAssignEnabled` / `repeatDispatchLimit` / `maxDispatchPerRound` / `maxConcurrentPerBot` / `dispatchIntervalMs`）。配置持久化到 `.rock/assistant.json`，`mcpEnabled` 委托 `rockLlmAdapter` 读写；编排轮询器按配置动态重启定时器、封顶每轮派发数、过滤达到重派上限的任务并写 `task.skip(reason:'retry-limit')`，派发 prompt 注入并发/每轮/重派上限。`rock-bot-manager` 删除助理控制区块及对应 Remote / 类型。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/src/types.ts` | 新增 `WorkflowConfig`；`DispatchSkipReason` 增 `'retry-limit'`；新增 `rockTasks/invalidConfig` 错误码 |
| `rock/packages/rock/rock-tasks/src/index.ts` | 用 `workflowConfig` 替换 `autoAssignEnabled`；`getWorkflowConfig` / `setWorkflowConfig(patch)` 替换旧 Remote；`mcpEnabled` 读写委托 `rockLlmAdapter`；关闭 MCP 联动关闭自动派发、开启自动派发校验 MCP；数值参数校验；`loadAssistantState` / `saveAssistantState` 读写 `.rock/assistant.json` 并兼容旧文件迁移；`restartOrchestrationTimer()` 随间隔改动重建定时器；`pollOrchestration` 记录任务派发次数、按上限过滤并写 `retry-limit` 日志；派发 prompt 注入三项上限 |
| `rock/packages/rock/rock-tasks/src/orchestration.ts` | 新增 `DispatchLimits` / `DispatchCandidateOptions` / `DispatchCandidateSelection` 与纯函数 `selectDispatchCandidates`；`buildDispatchPrompt(snapshot, config)` 追加派发约束段落 |
| `rock/packages/rock/rock-bot-manager/src/index.ts` | 删除 `getAssistantControl` / `setAssistantMcpEnabled` / `setAutoAssignEnabled` Remote 及 `rockTasksControl` / `rockLlmAdapterControl` 辅助方法 |
| `rock/packages/rock/rock-bot-manager/src/types.ts` | 删除 `AssistantControlState` 与两个对应错误码 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` | 工具栏新增「配置」按钮；`TasksSectionInjected.remote` 增 `getWorkflowConfig` / `setWorkflowConfig`；接入配置加载 / 保存与 `WorkflowConfigDrawer` |
| `rock/packages/rock/rock-tasks/src/client/WorkflowConfigDrawer.tsx`（新增） | 6 项配置表单：两个 `Switch`（MCP 部署、自动派发）+ 4 个数字输入（间隔按秒展示/编辑）；自动派发在 MCP 关闭时禁用，关闭 MCP 联动关闭自动派发；输入校验与保存 |
| `rock/packages/rock/rock-tasks/src/client/locales.ts` | `en` / `zh` 新增配置抽屉与 6 项文案 |
| `rock/packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 新增配置抽屉样式（复用 `--dsw-*` token） |
| `rock/packages/rock/rock-bot-manager/src/client/BotDetailDrawer.tsx` | 删除「专属助理」控制区块及相关 props / `Switch` import |
| `rock/packages/rock/rock-bot-manager/src/client/RockBotManagerSection.tsx` | 删除助理控制状态、MCP 确认弹窗、切换函数与传入 `BotDetailDrawer` 的 props |
| `rock/packages/rock/rock-bot-manager/src/client/locales.ts` / `rock-bot-manager.module.css` | 删除助理控制相关文案与样式 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无云端 schema 变更；配置落 Rock 本地 `.rock/assistant.json` |

## 4. 验证结果

- [x] 单元测试通过（`rock-tasks` / `rock-bot-manager` 相关 spec 共 21 个文件、181 用例通过，含新增 `workflow-config-drawer.client.spec.tsx`）
- [x] Lint / TypeCheck 通过（`pnpm run typecheck` 5 gate 全通过；`pnpm run build:check` 2 gate 全通过）
- [x] 功能验证通过（`pnpm run verify-client-ui-i18n` 通过，1395 个 Client UI 源文件）
- 验证说明：Rock worktree 执行上述命令，分支 `PLAN-0312/feat/rock-workflow-config-drawer` commit `8dd5929870`。

## 5. 踩坑记录

- worktree 无 `node_modules` 依赖链接，需先 `pnpm install --offline --ignore-scripts` 才能运行 vitest / typecheck。
- `.rock/assistant.json` 旧格式仅含 `autoAssignEnabled`，加载时其余字段回退默认值，且 `autoAssignEnabled` 受 `mcpEnabled` 约束。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
