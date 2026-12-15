# Agent Tool（工具管理与执行）

## 需求追溯

| Plan | Requirement | Development | Fix |
|------|-------------|-------------|-----|
| [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) | [REQ-0168 工具执行鉴权统一](../requirement/REQ-0168_TOOL_EXEC_AUTH_UNIFY.md)（done） | [开发记录](../development/REQ-0168_DEVELOPMENT.md) | — |
| | [REQ-0169 内部 runtime 工具调用改走 HTTP 网关 + bot key](../requirement/REQ-0169_INTERNAL_RUNTIME_HTTP.md)（done） | [开发记录](../development/REQ-0169_DEVELOPMENT.md) | — |
| | [REQ-0170 删除 `ak_live/as_live` 全链路](../requirement/REQ-0170_REMOVE_AGENT_TOOL_JWT.md)（done） | [开发记录](../development/REQ-0170_DEVELOPMENT.md) | — |
| | [REQ-0172 工具相关文档弃用标记](../requirement/REQ-0172_TOOL_DOCS_DEPRECATE.md)（done） | [开发记录](../development/REQ-0172_DEVELOPMENT.md) | — |
| | [REQ-0173 任务管理工具](../requirement/REQ-0173_TASK_MANAGEMENT_TOOLS.md)（done） | [开发记录](../development/REQ-0173_DEVELOPMENT.md) | — |
| [TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN](../plan/TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN.md) | [REQ-0176 工具 ID 四段式命名规范化 + 删除 executionChannel](../requirement/REQ-0176_TOOL_ID_FOUR_SEGMENT_NAMING.md)（done） | [开发记录](../development/REQ-0176_DEVELOPMENT.md) | — |
| | [REQ-0177 恢复 agent-role 读写工具](../requirement/REQ-0177_AGENT_ROLE_TOOLS_RESTORE.md)（done） | [开发记录](../development/REQ-0177_DEVELOPMENT.md) | — |
| | [REQ-0178 工具数据清空重建迁移脚本](../requirement/REQ-0178_TOOL_DATA_REBUILD_MIGRATION.md)（done） | [开发记录](../development/REQ-0178_DEVELOPMENT.md) | — |
| | [REQ-0179 前端 UI 协同修改（四段式 + 新 namespace 枚举适配）](../requirement/REQ-0179_FRONTEND_TOOL_NAMING_ADAPT.md)（done） | [开发记录](../development/REQ-0179_DEVELOPMENT.md) | — |
| [MCP_TOOL_CLIENT_PLAN](../plan/MCP_TOOL_CLIENT_PLAN.md) | [REQ-0180 后端 MCP Client 连接层 + 动态工具](../requirement/REQ-0180_MCP_CLIENT_BACKEND.md)（done） | [开发记录](../development/REQ-0180_DEVELOPMENT.md) | — |
| | [REQ-0181 前端 MCP 工具配置页](../requirement/REQ-0181_MCP_CLIENT_FRONTEND.md)（done） | [开发记录](../development/REQ-0181_DEVELOPMENT.md) | — |
| | [REQ-0182 composio 迁移下线](../requirement/REQ-0182_COMPOSIO_MCP_MIGRATION.md)（in-progress） | — | — |
| [TOOL_CALL_LOG_PAGE_RELOCATION_PLAN](../plan/TOOL_CALL_LOG_PAGE_RELOCATION_PLAN.md) | [REQ-0183 工具调用日志迁至数据状态 + Tools 页 UI 合规](../requirement/REQ-0183_TOOL_CALL_LOG_PAGE_RELOCATION.md)（in-progress） | [开发记录](../development/REQ-0183_DEVELOPMENT.md) | — |
| [TOOL_INTERNAL_EDIT_DRAWER_DEBUG_PLAN](../plan/TOOL_INTERNAL_EDIT_DRAWER_DEBUG_PLAN.md) | [REQ-0184 工具默认调试输入（debugInput）](../requirement/REQ-0184_TOOL_DEBUG_INPUT.md)（in-review） | [开发记录](../development/REQ-0184_DEVELOPMENT.md) | — |
| | [REQ-0185 内部工具编辑抽屉收敛 + 工具调试](../requirement/REQ-0185_INTERNAL_TOOL_DRAWER_DEBUG.md)（in-review） | [开发记录](../development/REQ-0185_DEVELOPMENT.md) | — |
| [TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN](../plan/TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN.md) | [REQ-0212 工具 builtinForAllBots + Update Task + 分配即执行权限](../requirement/REQ-0212_TOOL_BUILTIN_FOR_ALL_BOTS_AND_TASK_UPDATE.md)（done） | [开发记录](../development/REQ-0212_DEVELOPMENT.md) | — |

## 1. 功能设计

### 1.1 目标

- 为 Agent 提供统一的工具发现、执行、审计能力。
- 支持外部工具源（如 Composio）与系统内建工具（如 memo/skill）并存。
- 在不破坏历史调用的前提下，推进工具元模型统一与治理收敛。

### 1.2 数据结构

当前核心数据结构位于 `app/backend/src/shared/schemas/`：

| 集合 | Schema 文件 | 说明 |
|------|-------------|------|
| `agent_toolkits` | `toolkit.schema.ts` | 工具包实体（provider/namespace/auth/status/version） |
| `agent_tools` | `tool.schema.ts` | 工具定义（id/name/description/type/schema 等） |
| `agent_tool_executions` | `tool-execution.schema.ts` | 工具执行记录（入参、结果、状态、耗时） |

目标演进（详见技术设计文档）：

- `Toolkit`（管理边界）
- `Tool`（统一执行单元）
- `Adapter`（外部/内部工具协议转换）

### 1.3 核心逻辑

1. 工具发现：通过 `/tools` 提供工具列表，供 Agent 与管理端选择。
2. 工具执行：通过 `POST /tools/:id/execute` 触发工具调用，写入执行日志。**只接受 bot key（`sk-agent-*`）**；project key（`sk-proj-*`）与内部 HMAC 上下文均不可调用。
   - 运行时工具事件日志统一记录 `toolName/toolId/params`，用于系统进程日志与任务 Agent 日志对齐观测。
3. 统一发现：通过 `/tools/registry` 输出统一 `Tool` 视图，并支持按 provider/namespace 过滤。
4. 兼容映射：通过 `/tools/registry/mappings` 维护 legacy 与 unified tool id 映射。
5. 工具管理：前端通过右侧抽屉统一承载“执行/修改”Tab；修改页支持编辑（名称/描述/分类/状态/启用开关/prompt）并提供弃用入口（标记 `status=deprecated` 且 `enabled=false`）。`/tools/registry` 返回 `prompt` 字段，工具列表“有提示词/无提示词”与修改页回填均基于统一字段。
6. Provider 接入：搜索工具拆分为显式 Exa 与显式 Composio SERP 两类（`web-tools.service.ts` + `exa.service.ts` + `composio.service.ts`），并通过 canonical id 统一治理。
7. 编排工具：Orchestration MCP 当前覆盖 create/update/run/get/list、submit-task、report-task-run-result 操作。
8. Skill 工具：新增 `skill-master` toolkit，提供 `list-skills`（支持 title 模糊检索）与 `create-skill`（创建 skill）能力。
9. Agents MCP：`agent-master` toolkit 提供 `builtin.sys-mg.internal.agent-master.list-agents`（列表）与 `builtin.sys-mg.internal.agent-master.create-agent`（创建）能力；列表返回 `identify`（来自 `identity` memo 首条内容，缺失时为空字符串），并不再返回 `roleId/type`。`list-agents` 支持可选 `agentId` 精确查询，且返回 `runtimeStatus`（Redis task tool 级状态快照）。
10. Agent Role MCP：新增 `agent-role-master` toolkit，提供 `builtin.sys-mg.internal.agent-role-master.list-roles/create-role/update-role/delete-role` 能力，支持受控角色主数据管理。
11. RD 文档工具：`builtin.sys-mg.internal.rd-related.docs-write` 支持在 `docs/**` 下写入 `.md` 文档（`create/update/append`），并内置路径穿越与后缀白名单防护。
12. 治理约束：工具可见性与可执行性直接由 `Agent.tools` 控制（2026-11-20 起角色/MCP Profile 白名单不再参与工具授权，角色仅作为创建 Bot 的提示字段）。
13. 工具级 Prompt：`tools` 支持 `prompt` 字段，Agent 运行时会按已授权工具自动注入对应 system 提示，不再依赖角色硬编码。
14. 演进方向：对外统一为原子 `Tool`，对内保留 `Toolkit` 管理能力。
15. 需求管理 MCP：`requirement` toolkit 当前为（list/get/create/update-status/update/sync-github）；其中看板并入 `list(view=board)`，分配与评论并入 `update(action=assign|comment)`，统一代理 EI 需求 API。
16. 编排上下文分级：Orchestration MCP 新增 `meeting/autonomous` 双上下文断言，允许 CTO 在非会议场景发起编排治理。
17. 工具分发架构：`ToolService` 逐步转为编排层，具体域逻辑拆分至 `InternalApiClient`、`ToolGovernanceService` 及多类 handler（orchestration/requirement/repo/model/skill/audit/meeting）。
18. 内置工具目录治理：`builtin-tool-catalog.ts` 承载内置工具清单，`builtin-tool-definitions.ts` 承载常量与清理列表，减少 `tool.service.ts` 静态数据耦合。
19. 鉴权统一（2026-11-28，PLAN-0276）：~~旧 Agent Credential + JWT token exchange（`ak_live/as_live` → HS256）已全链路删除~~；`POST /tools/:id/execute` 改为网关 **bot key（`sk-agent-*`）/ project key（`sk-proj-*`）** 双凭证鉴权，内部 runtime 亦物理走 HTTP 网关 + bot key（REQ-0165~0170）。（2026-12-15 起进一步收敛为**仅 bot key**，见第 35 条）
20. 内部消息工具：新增 `builtin.sys-mg.mcp.inner-message.send-internal-message`，Agent 可直连 legacy `/inner-messages/direct` 发内部消息，并返回 `messageId/status/sentAt` 作为发送回执。
21. 手动 seed 支持 `--mode=append|sync`：`append` 仅追加新内置工具/新 profile，并对已存在 profile 仅追加 `tools`；默认 `sync` 保持全量对齐行为。
22. 会议分配执行提示：`requirement.update-status / requirement.update(action=assign) / send-internal-message` 增加闭环执行 prompt（一次确认即执行、先分配后通知、三段式回执、默认短版通知）。
23. 工具参数契约按需注入：运行时默认仅注入工具目录（id/name/description）；当出现参数错误时，仅对当前失败工具回填 `inputSchema` 做修正重试，避免把全部工具 schema 常驻到上下文。
24. RD 仓库写入工具：新增 `builtin.sys-mg.internal.rd-related.repo-writer`，支持 `git-clone` 到 `data/repos/**`，并内置 HTTPS 协议限制与目录沙箱防护。
25. Prompt Registry 写入工具：新增 `builtin.sys-mg.mcp.prompt-registry.save-template`，支持单条/批量保存 PromptTemplate，按 `scene+role` 自动递增版本并可选自动发布；`category` 必须为 `system/recruitment`，且 `recruitment` 类强制 `role=<domain>:<persona-role>`。
26. Prompt Registry 读取工具：新增 `builtin.sys-mg.mcp.prompt-registry.list-templates`（摘要列表，不含 content）与 `builtin.sys-mg.mcp.prompt-registry.get-template`（按 `scene+role` 或 `templateId` 获取完整内容），支持 Agent 在绑定前先检索后读取。
27. 新增元工具 `builtin.sys-mg.internal.tool-meta.get-tool-schema`：允许 Agent 在不确定参数结构时先查询目标工具 `inputSchema`，减少盲猜参数导致的重试扣分。
28. 内置工具新增 `authFree` 标记（⚠️ 2026-12-09 已由下文第 32 条 `builtinForAllBots` 取代）：`search-memo`、`append-memo`、`send-internal-message`、`get-tool-schema` 改为默认免授权工具，通过 `AUTH_FREE_TOOL_IDS` 静态集合统一分配给全部 Agent。
29. 内置工具瘦身（2026-11）：分两轮下线 27 个低使用率/未绑定工具，内置工具由 53 个收敛为 26 个：
   - 第一轮：代码阅读 + 智能工程类 13 个（`fs.repo_read/repo_write/docs_read/docs.write/git.commit_list`、`statistics.*`、`data-collection.*`、`discussion-outline.manage`、`prompt-registry.*`）。
   - 第二轮：编排 + 需求类 14 个（`orchestration.*` 8 个、`requirement.*` 6 个），对应编排/需求后端能力已下线，同步删除 handler 与角色绑定。
   详见 `docs/plan/AGENT_TOOL_UNUSED_BUILTIN_CLEANUP_PLAN.md`。
30. 工具鉴权下放 Bot（2026-11-20）：工具/权限不再经角色（`agent_roles`）白名单与权限继承，改为直接分配给 Bot（`agent.tools`/`agent.permissions`）。后端 `agent.service.ts`（创建/更新）、`agent-role.service.ts`（`getAllowedToolIds`）、`tool-execution.service.ts`（`requiredPermissions` 聚合）三处角色鉴权逻辑已注释禁用；前端取消角色工具白名单过滤，并隐藏「工具权限集管理/工具权限管理」入口与角色工具数据列。`Agent` 仍存 `roleId`，Schema 未改。详见 `docs/development/AGENT_ROLE_TOOL_AUTH_DIRECT_BOT_DEVELOPMENT.md`。
31. 工具展示名对齐 bot 术语（2026-12-09，PLAN-0290）：`List Agents → List Bots`、`Create Agent → Create Bot`（工具 ID `builtin.agent.bot.list/create` 不变），描述与 prompt 文案同步改为 bot 语义。
32. 工具「全员内置」页面化（2026-12-09，PLAN-0290）：`Tool.builtinForAllBots`（DB 字段，工具管理页可勾选）取代硬编码 `authFree`/`AUTH_FREE_TOOL_IDS`。运行时由 `ToolRegistryService.getBuiltinForAllBotsToolIds()` 动态合并进 `agent-role.getAllowedToolIds` 与 `mcp.resolveToolIds`，**不写入 `bot.tools`**：勾选即对所有 bot 生效、取消立即失效；seed 仅在创建时写入 catalog 初始值并在 sync 时回填历史缺失字段，不覆盖页面设置。
33. 工具执行鉴权收敛为「分配即可用」（2026-12-09，PLAN-0290）：删除 `tool-execution.service.ts` 中 `requiredPermissions` 校验与角色权限缓存，`agent.permissions` 已彻底删除（字段 + 代码逻辑，REQ-0213；迁移脚本 `migrate:remove-agent-permissions`），前端 bot 弹窗改为声明文案「工具分配即授权」。剩余闸门：工具启用、agent 存在、bot key 要求 active、project key 归属/白名单、intern tier 系统管理工具黑名单、API key scope、工具分配（`agent.tools ∪ builtinForAllBots`）。（project key 归属/白名单与 API scope 已于 2026-12-15 移除，见第 35 条）
34. 任务工具收敛（2026-12-09，PLAN-0290）：新增 `builtin.work.task.update`（Update Task，元信息编辑 + 可选状态流转），下线 `builtin.work.task.update-status`（DB 记录由 seed 的 `TOOL_IDS_TO_PURGE_ON_SYNC` 清理）。历史 plan `docs/plan/TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN.md` 中 `update-status` 的命名记录仅作历史参考。
35. 工具执行鉴权收敛为「仅 bot key」（2026-12-15）：`POST /api/tools/:id/execute` 的 `AgentToolAuthGuard` 只接受 `sk-agent-*`（`resolveAgentByKey`），并移除 project key（`x-project-api-key-context`）与内部 HMAC（`x-user-context`）分支；`InternalContextMiddleware` 对工具执行端点只豁免 bot key。`ToolExecutionService` 入口强制要求 `auth.mode=agent-api-key` 且带 `keyId`，agent 必须 active；工具分配校验恒开启（`builtinForAllBots` 例外），删除 `TOOLS_AUTH_STRICT_PERMISSIONS`、project key 归属/白名单与 API scope 分支。MCP 端点（`POST /api/v1/mcp`）同样只接受 bot key。内部 runtime 仍经网关出示 bot key（REQ-0169）。

### 1.4 工具执行鉴权（当前）

- **唯一凭证**：bot key（`Authorization: Bearer sk-agent-*`）。`POST /api/tools/:id/execute`（`AgentToolAuthGuard` + `InternalContextMiddleware`）与 MCP `POST /api/v1/mcp`（`McpController`）均只接受 bot key；project key（`sk-proj-*`）、内部 HMAC（`x-user-context`）一律 401。
- **身份来源**：执行 agent 由 `AgentApiKeyService.resolveAgentByKey` 解析，`body.agentId` 不再作为身份来源。
- **入口二次校验**：`ToolExecutionService.executeTool` 要求 `auth.mode=agent-api-key` 且带 `keyId`；agent 必须存在且 `isActive=true`。
- **授权闸门**：工具启用、intern tier 系统管理工具黑名单、工具分配（`agent.tools ∪ builtinForAllBots`，`builtinForAllBots` 例外）；不再校验 `requiredPermissions`、project key 归属/白名单、API scope。
- **内部 runtime**：工具调用仍物理走网关 + bot key（REQ-0169）；不再有进程内直调或内部 HMAC 工具调用路径。
- **MCP**：`tools/list` = `agent.tools ∪ builtinForAllBots`；`tools/call` 委托 `ToolExecutionService.executeTool`，鉴权上下文为 `agent-api-key`。project key 的 MCP 接入已移除。

---

## 2. 相关文档

### 规划文档 (docs/plan/)

| 文件 | 说明 |
|------|------|
| `TOOLING_UNIFICATION_ARCHITECTURE_PLAN.md` | 工具系统统一化详细实施计划 |
| `TOOLING_UNIFICATION_TOOL_MIGRATION_CHECKLIST.md` | 工具存量迁移映射与下线清单 |
| `MCP_PROFILE_GOVERNANCE_MASTER_PLAN.md` | MCP Profile 治理与工具白名单计划 |
| `AGENT_TOOL_MANAGEMENT_UI_OPTIMIZATION_PLAN.md` | 工具管理页与调用日志 Tab 展示优化计划 |
| `TOOL_ID_NAMESPACE_FORMAT_OPTIMIZATION_PLAN.md` | Tool ID 命名层级与 namespace 优化计划 |
| `TOOL_SERVICE_SPLIT_BUILTIN_UNIFICATION_PLAN.md` | ToolService 拆分与 builtin 目录统一改造计划 |
| `TOOL_CALL_LOG_PAGE_RELOCATION_PLAN.md` | 工具调用日志迁至「数据状态」+ Tools 页 UI 合规修复 |

### 开发总结 (docs/development/)

| 文件 | 说明 |
|------|------|
| `TOOLING_UNIFICATION_ARCHITECTURE_PLAN.md` | 工具系统统一化架构改造开发总结 |
| `AGENTS_TOOLS_MIGRATION_PLAN.md` | agents/tools 模块迁移与边界收敛总结 |
| `MCP_PROFILE_GOVERNANCE_MASTER_PLAN.md` | 工具白名单治理开发沉淀 |
| `TOOL_PROMPT_INJECTION_PLAN.md` | 工具级 prompt 注入与历史数据回填总结 |

### 技术文档 (docs/technical/, docs/api/)

| 文件 | 说明 |
|------|------|
| `technical/TOOLING_UNIFICATION_ARCHITECTURE_DESIGN.md` | 工具系统统一化技术设计 |
| `technical/MCP_PROFILE_GOVERNANCE_TECHNICAL.md` | Agent 工具白名单治理技术设计 |
| `technical/TOOL_ID_NAMESPACE_FORMAT_OPTIMIZATION_DESIGN.md` | Tool ID 五段式命名与 namespace 分类设计 |
| `technical/AGENT_TOOL_AUTH_JWT_CREDENTIAL_TECHNICAL_DESIGN.md` | Agent 凭证换 token + JWT 工具鉴权升级设计（已弃用，历史参考） |
| `technical/SEAGULL_MCP_SERVER_CONTRACT.MD` | MCP 服务端契约（工具执行只接受 bot key） |
| `guide/AUTH_CREDENTIAL_LAYERS.MD` | 鉴权凭证分层与当前工具执行鉴权口径 |
| `technical/TOOL_SERVICE_SPLIT_BUILTIN_UNIFICATION_DESIGN.md` | ToolService 拆分（Facade+Registry+Execution+Dispatcher）技术设计 |
| `api/AGENTS_API.md` | Tools/Agent/MCP 相关接口清单 |

---

## 3. 相关代码文件

### 后端 Tools 模块 (app/backend/apps/agents/src/modules/tools/)

| 文件 | 功能 |
|------|------|
| `tool.module.ts` | Tools 模块装配与依赖注入 |
| `tool.controller.ts` | 工具列表、执行、执行统计接口 |
| `tool.service.ts` | Facade：保持外部 API 不变，内部委托 registry/execution |
| `tool-registry.service.ts` | Tool/Toolkit 种子、CRUD、查询、路由、执行历史聚合 |
| `tool-execution.service.ts` | 执行引擎（鉴权、输入校验、重试、结果归一化） |
| `tool-execution-dispatcher.service.ts` | 分发路由：tool id 到 builtin handler 的映射 |
| `tool-identity.util.ts` | Tool Identity 解析与 metadata 构建纯函数 |
| `internal-api-client.service.ts` | 内部 HTTP 调用封装（签名头、超时、错误摘要） |
| `tool-governance.service.ts` | 工具治理策略（限流/熔断/超时/重试/幂等） |
| `builtin-tool-catalog.ts` | 内置工具清单与实现 ID 目录 |
| `builtin-tool-definitions.ts` | Tool 常量、虚拟/废弃工具 ID 列表 |
| `builtin/index.ts` | builtin handlers barrel export |
| `builtin/agent-model-tool-handler.service.ts` | 模型管理类工具处理器 |
| `builtin/skill-tool-handler.service.ts` | Skill 类工具处理器 |
| `builtin/audit-tool-handler.service.ts` | 人工操作审计工具处理器 |
| `builtin/meeting-tool-handler.service.ts` | 会议类工具处理器 |
| `builtin/web-tools.service.ts` | Web Search/Web Fetch/Content Extract 内置工具实现 |
| `builtin/agent-master-tool-handler.service.ts` | Agent MCP（list/create）处理器 |
| `builtin/agent-role-tool-handler.service.ts` | Agent Role MCP（list/create/update/delete）处理器 |
| `builtin/memo-tool-handler.service.ts` | Memo MCP（search/append）处理器 |
| `builtin/communication-tool-handler.service.ts` | 通讯工具（Slack/Gmail/Inner Message）处理器 |
| `exa.service.ts` | Exa 搜索接入（默认 web search provider） |
| `composio.service.ts` | Composio 工具包接入与调用封装 |

### Agents Schema (app/backend/apps/agents/src/schemas/)

| 文件 | 功能 |
|------|------|
| `tool.schema.ts` | 工具定义模型 |
| `tool-execution.schema.ts` | 工具执行记录模型 |

### 集成调用

| 文件 | 功能 |
|------|------|
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | Agent 运行链路中的工具可用集与调用协同 |
| `app/backend/apps/gateway/src/gateway-proxy.service.ts` | `/api/tools/**` 网关分流与日志透传 |
| `app/backend/src/modules/agents-client/agent-client.service.ts` | legacy 后端访问 agents 服务时的工具执行历史查询（`getToolExecutions`） |

### 前端 Tools 页面 (frontend/src/)

| 文件 | 功能 |
|------|------|
| `pages/Tools.tsx` | 工具管理页（内部工具/MCP 工具 Tab、按 provider/namespace/toolkit 筛选、工具模糊搜索、表格列表、统计卡片走 summary 聚合、右侧抽屉执行/修改 Tab、修改内置弃用、语义色 + 中文枚举 + ConfirmDialog 二次确认） |
| `pages/ToolCallLogs.tsx` | 工具调用日志页（数据状态分组，分页/筛选/排序/四态，工具与 Agent 显示 name） |
| `services/toolService.ts` | 工具注册表、更新/弃用、执行历史、执行统计、分页日志查询、聚合摘要、工具执行接口封装 |
