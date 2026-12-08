# Plan: TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0290 |
| 所属 Feature | [Agent Tool](../feature/AGENT_TOOL.md) · [Work Queue](../feature/WORK_QUEUE.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-015801d5-9c5e-473b-ba9d-7dc9ddcbd485 |
| 分支 | `PLAN-0290/feat/tool-builtin-for-all-bots` |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-12-09 |

## 2. 背景

1. 工具展示名与 bot 语义不一致：`List Agents` / `Create Agent` 已对应工具栏 `builtin.agent.bot.*`，但名称仍叫 Agent。
2. 任务工具只支持「状态流转」（`builtin.work.task.update-status`），没有「更新元信息」能力，bot 无法改标题/描述/负责人/标签等。
3. 「全员默认工具」是 catalog 硬编码 `authFree: true`（4 个），由静态集合 `AUTH_FREE_TOOL_IDS` 注入运行时；管理页无法配置，且 `initializeBuiltinTools` 每次 sync 会用 catalog 覆盖 DB，页面设置留不住。
4. 工具执行鉴权存在两套闸门：**工具分配**（`agent.tools`）+ **执行权限**（`tool.requiredPermissions` vs `agent.permissions`）。后者依赖前端「自动赋权」在创建/编辑时把权限合并进 `agent.permissions`，后端无兜底，导致「工具已分配、权限没给」的 bot 调用被拦（如 `Tool permission denied: missing=task_write`）。

## 3. 目标

- 工具名与 bot 术语对齐（`List Bots` / `Create Bot`）。
- 任务工具收敛为一个 `Update Task`（元信息 + 状态流转），下线 `Update Task Status`。
- 新增工具级 `builtinForAllBots` 属性：工具管理页可勾选，运行时动态合并（不改写 `bot.tools`），勾选即生效、取消即失效，seed 不覆盖页面设置。
- 工具执行鉴权收敛为「**分配即可用**」：删除 `requiredPermissions` 校验，`agent.permissions` 退化为历史/展示字段。

## 4. 执行步骤

1. [x] Tool schema 增加 `builtinForAllBots`；catalog `authFree` 迁移为 `builtinForAllBots`
2. [x] 工具改名 `List Agents → List Bots`、`Create Agent → Create Bot`
3. [x] 新增 `builtin.work.task.update`（元信息 + 状态流转），下线 `builtin.work.task.update-status`
4. [x] 种子双路径改为「只在创建时写 `builtinForAllBots`」，sync 回填历史缺失字段
5. [x] 运行时收口：`agent-role` / `mcp` 改为查 DB，`tool-execution` 分配校验读 DB 字段
6. [x] 删除 `requiredPermissions` 执行校验；前端「自动赋权」勾选项改为声明文案
7. [x] 前端 Tools 页「全员内置」开关 + 列表徽标；补测试与文档

## 5. 文件级实施指导

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/tool.schema.ts` | 新增 `builtinForAllBots`（`default:false`、`index`）；`authFree` 标 `@deprecated` | `builtinForAllBots?: boolean` | DB 字段可读写；前端能拿到 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-definitions.ts` | 新增 `TOOL_ID__TASK_UPDATE`；删除 `TOOL_ID__TASK_UPDATE_STATUS` | `builtin.work.task.update` | 常量唯一、无旧常量引用 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | 两处改名；4 处 `authFree` → `builtinForAllBots`；`update-status` 条目替换为 `Update Task`；`AUTH_FREE_TOOL_IDS` → `INITIAL_BUILTIN_FOR_ALL_BOTS_TOOL_IDS` | `Update Task` 参数：`taskId`(必填) + title/description/projectId/assignee/priority/dueAt/tags/skills/status/reason | 列表出现新名称与新工具；旧工具消失 |
| `app/backend/apps/agents/src/modules/tools/builtin/task-tool-handler.service.ts` | 新增 `update()`（元信息合并 + 可选状态流转）；抽出 `applyStatusTransition()`；删除 `updateStatus()` | `update(parameters, agentId)` → `toSummary(doc)` | 只传 title 不清空其它字段；只传 status 不改元信息；非法 status 先报错再不写 |
| `app/backend/apps/agents/src/modules/tools/tool-execution-dispatcher.service.ts` | case 改为 `TOOL_ID__TASK_UPDATE → taskToolHandler.update` | — | 调用 `builtin.work.task.update` 正确分发 |
| `app/backend/apps/agents/src/modules/tools/tool-execution.service.ts` | 删除 `requiredPermissions` 校验块、`resolveRoleAndProfilePermissions` 及其缓存；`authFree` → `builtinForAllBots` | 分配校验：`enforceAssignment && !builtinForAllBots && !assigned` | 已分配即可执行；未分配仍 `Tool not assigned` |
| `app/backend/apps/agents/src/modules/tools/tool-registry.service.ts` | 新增 `getBuiltinForAllBotsToolIds()` + `backfillBuiltinForAllBots()`；更新分支不再写 `authFree`/`builtinForAllBots`；`getToolRegistry` 返回新字段 | `getBuiltinForAllBotsToolIds(): Promise<string[]>` | 页面勾选后重启不被覆盖 |
| `app/backend/apps/agents/src/modules/tools/tool.service.ts` | 透传 `getBuiltinForAllBotsToolIds()` | — | agent-role / mcp 可复用 |
| `app/backend/apps/agents/src/modules/agents/agent-role.service.ts` | `getAllowedToolIds` 改为 DB 动态合并 | `uniqueStrings(agent.tools, builtinForAllBotsIds)` | 未绑定 bot 也能看到默认工具 |
| `app/backend/apps/agents/src/modules/mcp/mcp.service.ts` | `resolveToolIds` 改为 DB 动态合并 | — | MCP `tools/list` 含默认工具 |
| `app/backend/scripts/seed/builtin-tool-seed.ts` | `TOOL_IDS_TO_PURGE_ON_SYNC` 加 `builtin.work.task.update-status`；新增 `backfillBuiltinForAllBots()` 并入结果 | seed 返回新增 `builtinForAllBotsBackfilled` | sync 后旧工具被清理、历史工具回填一次 |
| `app/frontend/src/types/index.ts` | `Tool` 加 `builtinForAllBots?: boolean` | — | 类型通过 |
| `app/frontend/src/pages/Tools.tsx` | 列表徽标「全员内置」+ 设置 Tab 勾选（随 `PUT /tools/:id` 保存） | `onSave({ enabled, builtinForAllBots, prompt })` | 勾选后落库、刷新仍为勾选 |
| `app/frontend/src/components/agents/CreateAgentModal.tsx` / `EditAgentModal.tsx` | 「自动赋权」勾选项改为声明文案「工具分配即授权」；payload 不变 | `permissions` 字段保留同步写入 | 弹窗无「自动赋权」开关；创建/编辑仍成功 |
| `app/data/seed/skills/seagull-bot-rd-worker.md` | 工具表 `update-status` → `update`；`List Agents` → `List Bots` | — | 重新同步 skill 后 bot 指导一致 |
| 测试 | 新增 `task-tool-handler.service.spec.ts`；更新 `tool-execution.service.spec.ts`、`mcp.service.spec.ts`、`tool-execution-dispatcher.service.spec.ts` | — | `jest tools|mcp` 通过 |

## 6. Requirement 拆解

| Requirement | 内容 | 状态 |
|---|---|---|
| [REQ-0212](../requirement/REQ-0212_TOOL_BUILTIN_FOR_ALL_BOTS_AND_TASK_UPDATE.md) | 工具改名 + Update Task + builtinForAllBots + 分配即执行权限 | done |
| [REQ-0213](../requirement/REQ-0213_REMOVE_AGENT_PERMISSIONS.md)（增补） | 删除 `Agent.permissions`（DB 字段 + 全部代码逻辑） | done |

## 7. 风险与决策

- **权限治理弱化（已确认）**：删除 `requiredPermissions` 后，admin 级工具不再二次校验；剩余闸门 = 工具分配 + intern tier 系统工具黑名单 + API key scope + bot 活跃态/项目归属。后续如需更细治理，引入 tool-level allowlist，不回退 `permissions`。
- **默认工具不写入 `bot.tools`**：bot 详情页工具列表不显示默认工具，靠 Tools 页「全员内置」徽标区分；好处是取消勾选即时失效、不污染 bot 配置。
- **执行器侧 skill 需重新同步**：`update-status` 下线后，已部署 bot 的 skill 文本需按新 seed 重新下发。
- **状态机约束不变**：`submit` 仍严格要求 `bot-completed → awaiting-review`。

## 8. 增补（REQ-0213）：删除 Agent.permissions

REQ-0212 收敛鉴权后 `Agent.permissions` 已无逻辑用途，本次彻底移除，避免「还需要配权限」的误导。

| 文件（修改/新增） | 改动要点 | 验收点 |
|---|---|---|
| `apps/agents/src/schemas/agent.schema.ts` | 删除 `permissions` @Prop | `agent_bots` 不再生成该字段 |
| `src/shared/types.ts` | `Agent` 镜像接口删除 `permissions` | 后端类型对齐 |
| `apps/agents/src/modules/agents/agent.service.ts` | 创建不再写 `permissions`；删除注释掉的角色权限继承块 | 新建 bot 无该字段 |
| `apps/agents/src/modules/tools/builtin/agent-tool-handler.service.ts` | MCP 建 bot 参数/payload 去掉 `permissions`；列表不再合并 `plain.permissions` | MCP 建 bot 成功且无该字段 |
| `apps/agents/src/modules/tools/builtin-tool-catalog.ts` | Create Bot 工具参数去掉 `permissions` | LLM 不会再传该参数 |
| `scripts/bootstrap/team-seed-loader.ts` | bot 文档不再写 `permissions` | seed 后 bot 无该字段 |
| `src/modules/employees/employee.service.ts` | 专属助理模版不再透传 `permissions` | 助理创建成功 |
| `scripts/migrate/remove-agent-permissions.ts`（新增） | `--dry-run` + `$unset` 幂等迁移 | 存量数据字段被清除 |
| `app/frontend/src/*` | 类型/payload/弹窗/克隆/JSON 导入导出/模版移除；删除 `buildAutoGrantedPermissions`、`getToolRequiredPermissionIds` 与工具权限徽标 | 前端 `tsc` 通过、无 `agent.permissions` 引用 |

**保留**：`agent_roles.permissions*`、MCP Profile / ToolPermissionSet 的 `permissions`（角色派生展示）、`tool.requiredPermissions`（元数据）、API Key `auth.permissions`/`scopes`、`Employee.permissions`。
