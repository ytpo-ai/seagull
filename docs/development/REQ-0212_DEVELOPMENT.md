# REQ-0212 开发记录：工具 builtinForAllBots + Update Task + 分配即执行权限

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0212 |
| 所属 Plan | [PLAN-0290](../plan/TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN.md) |
| 分支 | `PLAN-0290/feat/tool-builtin-for-all-bots` |
| Agent Name | dsh |
| Agent Session | session-015801d5-9c5e-473b-ba9d-7dc9ddcbd485 |
| 状态 | done |
| 完成日期 | 2026-12-09 |

## 2. 实现摘要

### 2.1 工具改名（展示名）

- `builtin.agent.bot.list`：`List Agents → List Bots`，description / prompt 文案改 bot 语义。
- `builtin.agent.bot.create`：`Create Agent → Create Bot`。
- 工具 ID 不变（本就是 `builtin.agent.bot.*`）。

### 2.2 任务工具：新增 Update Task，下线 Update Task Status

- 新增 `builtin.work.task.update`（`TOOL_ID__TASK_UPDATE`），参数：`taskId`（必填）+ `title/description/projectId/assignee/priority/dueAt/tags/skills/status/reason`。
- `TaskToolHandler.update()`：先校验 status 合法性 → 合并元信息（`hasOwnProperty` 逐字段，未传字段取当前值，避免 `WorkQueueService.update` 的 `|| null` 清空语义）→ 有 status 时走 `applyStatusTransition()`（`run / markBotCompleted / submit / cancel`）→ 返回最新 `toSummary`。
- 删除 `TaskToolHandler.updateStatus()` 与 dispatcher 中对应 case；`TOOL_IDS_TO_PURGE_ON_SYNC` 增加 `builtin.work.task.update-status` 清理 DB 残留。

### 2.3 工具 builtinForAllBots

- `Tool` schema 新增 `builtinForAllBots`（index，默认 false）；`authFree` 标 `@deprecated`（仅用于历史回填）。
- catalog：4 个原 `authFree` 工具改为 `builtinForAllBots: true`（send-internal-message / get-tool-schema / bot.show / checkin）；静态集合更名 `INITIAL_BUILTIN_FOR_ALL_BOTS_TOOL_IDS`，仅作种子初始值。
- 种子双路径（`scripts/seed/builtin-tool-seed.ts`、`ToolRegistryService.initializeBuiltinTools`）：创建时写 catalog 初始值，**更新分支不再覆写**；sync 时对 `builtinForAllBots: { $exists: false }` 的历史记录一次性回填（catalog 初始值 ∪ 旧 `authFree`）。
- 运行时候选集 `ToolRegistryService.getBuiltinForAllBotsToolIds()`（`builtinForAllBots=true` 且 `enabled≠false`、`status≠deprecated`），`AgentRoleService.getAllowedToolIds` 与 `McpService.resolveToolIds` 改为动态合并；`ToolExecutionService` 分配校验读 `tool.builtinForAllBots`。
- 前端 Tools 页：列表新增「全员内置」徽标；配置抽屉新增「全员 bot 默认内置」勾选，随 `PUT /tools/:id` 保存（`builtinForAllBots` 走既有 `updateTool` 透传）。

### 2.4 工具分配即执行权限

- 删除 `ToolExecutionService.authorizeToolExecution` 中 `requiredPermissions` 校验块，删除 `resolveRoleAndProfilePermissions()` 及其缓存与 `AgentRole` 注入。
- 保留闸门：工具启用、agent 存在、bot key 要求 active、project key 归属/白名单、intern tier 系统管理工具黑名单、API key scope、工具分配。
- `agent.permissions` 字段保留不动（历史数据不清理），前端「自动赋权」勾选项改为声明文案「工具分配即授权」，payload 结构不变（仍同步写入 `permissions`）。

## 3. 代码改动点

| 文件 | 改动 |
|---|---|
| `apps/agents/src/schemas/tool.schema.ts` | 新增 `builtinForAllBots`；`authFree` 标 deprecated |
| `apps/agents/src/modules/tools/builtin-tool-definitions.ts` | `TOOL_ID__TASK_UPDATE` 取代 `TOOL_ID__TASK_UPDATE_STATUS` |
| `apps/agents/src/modules/tools/builtin-tool-catalog.ts` | 改名 + `Update Task` 条目 + `builtinForAllBots` + 集合改名 |
| `apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | `update()` + `applyStatusTransition()`，删 `updateStatus()` |
| `apps/agents/src/modules/tools/tool-execution-dispatcher.service.ts` | 任务工具 case 切换 |
| `apps/agents/src/modules/tools/tool-execution.service.ts` | 删权限闸门与角色权限缓存；分配校验改读 `builtinForAllBots` |
| `apps/agents/src/modules/tools/tool-registry.service.ts` | `getBuiltinForAllBotsToolIds()`、`backfillBuiltinForAllBots()`、registry 视图新字段、更新分支不覆写 |
| `apps/agents/src/modules/tools/tool.service.ts` | 透传 `getBuiltinForAllBotsToolIds()` |
| `apps/agents/src/modules/agents/agent-role.service.ts` | `getAllowedToolIds` 动态合并 |
| `apps/agents/src/modules/mcp/mcp.service.ts` | `resolveToolIds` 动态合并 |
| `scripts/seed/builtin-tool-seed.ts` | 清理旧工具 ID + `builtinForAllBots` 回填 |
| `app/frontend/src/types/index.ts` | `Tool.builtinForAllBots` |
| `app/frontend/src/pages/Tools.tsx` | 徽标 + 开关 + 保存字段 |
| `app/frontend/src/components/agents/CreateAgentModal.tsx`、`EditAgentModal.tsx` | 勾选项 → 声明文案 |
| `app/data/seed/skills/seagull-bot-rd-worker.md` | 工具表更新 |

## 4. 测试

- 新增 `task-tool-handler.service.spec.ts`（6 例）：缺 taskId、只改 title、只改 status、submit/cancel 分流、非法 status 不写、显式清空字段。
- 更新 `tool-execution.service.spec.ts`：`builtinForAllBots` 免分配、非默认工具拦截、**已分配即执行（无需 permissions）**。
- 更新 `mcp.service.spec.ts`：`tools/list` 合并 DB 默认工具。
- 更新 `tool-execution-dispatcher.service.spec.ts`：补齐构造参数（原先缺 `checkinToolHandler`，套件无法编译）。
- 结果：`jest apps/agents/src/modules/tools apps/agents/src/modules/mcp` → 47 passed；`meeting-tool-handler.service.spec.ts` 2 例失败为**存量问题**（main 上 handler 返回 `meeting = result`，spec mock 的是 `{ data }`），与本需求无关。
- `npx tsc --noEmit`（前端）通过；`npx nest build agents` 通过。

## 5. 踩坑与注意

1. `WorkQueueService.update()` 用 `input.projectId || null` 等写法，**未传字段会被清空**——Update Task 必须先取当前值合并再调用。
2. 种子 `updateOne` 的 `$set` 会覆盖 catalog 字段，因此 `builtinForAllBots` 只在创建时写；否则页面勾选每次重启被重置。
3. `builtinForAllBots` 工具**不写入** `bot.tools`：bot 详情页工具列表不显示这类工具，需靠 Tools 页徽标区分；收益是取消勾选即时失效。
4. `seagull-bot-rd-worker.md` 属 seed skill，改的是源文件；已部署 bot 需重新同步才会拿到 `Update Task` 说明。

## 6. 遗留

- `meeting-tool-handler.service.spec.ts` 两例存量失败（`result.meeting.id` 与 handler 返回结构不一致），建议单独 fix。
- `docs/plan/AGENT_TOOL_AUTO_PERMISSION_TOGGLE_PLAN.md` 等历史 plan 中「自动赋权」描述已过时，仅作历史记录保留。
