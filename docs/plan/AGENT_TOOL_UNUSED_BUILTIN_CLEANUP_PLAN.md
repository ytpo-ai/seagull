# Agent 内置工具瘦身计划（删除代码阅读 + 智能工程类无用工具）

## 1. 背景

`builtin-tool-catalog.ts` 当前内置 53 个工具。经梳理发现：

- 5 个工具**从未被任何角色绑定**（完全无用）：`repo-writer`、`discussion-outline.manage`、`prompt-registry.save/list/get`。
- 代码阅读类（`repo_read/docs_read/commit_read`）内部存在冗余（`docs_read`、`commit_read` 的 prompt 已声明「优先使用 repo_read」）。
- 智能工程类工具（`statistics.*`、`data-collection.*`、`discussion-outline`、`prompt-registry.*`）依赖外部 EI/讨论服务，且仅个别角色绑定、实际使用率低。

经与用户确认，按 **A+B+C 方案**执行：删除全部「代码阅读 + 智能工程」类内置工具，仅保留 `web / 通讯 / agent 管理 / 编排 / 会议 / 需求 / 记忆 / 审计` 等必要工具。

## 2. 移除清单（13 个工具）

| 工具 ID | 名称 | 分类 |
|---|---|---|
| `builtin.engineering.internal.fs.repo_read` | Repo Read | 代码阅读 |
| `builtin.engineering.internal.fs.repo_write` | Repo Writer | 代码阅读 |
| `builtin.engineering.internal.fs.docs_read` | Code Docs Reader | 代码阅读 |
| `builtin.engineering.internal.fs.docs.write` | Code Docs Writer | 代码阅读 |
| `builtin.engineering.internal.git.commit_list` | Code Updates Reader | 代码阅读 |
| `builtin.engineering.mcp.statistics.files-run` | Engineering Statistics Run | 智能工程 |
| `builtin.engineering.mcp.statistics.docs-heat-run` | Docs Heat Run | 智能工程 |
| `builtin.sys-mg.mcp.data-collection.get-source-config` | Data Collection Get | 智能工程 |
| `builtin.sys-mg.mcp.data-collection.write-record` | Data Collection Write | 智能工程 |
| `builtin.engineering.mcp.discussion-outline.manage` | Discussion Outline Manage | 智能工程 |
| `builtin.sys-mg.mcp.prompt-registry.save` | Prompt Save | 智能工程 |
| `builtin.sys-mg.mcp.prompt-registry.list` | Prompt List | 智能工程 |
| `builtin.sys-mg.mcp.prompt-registry.get` | Prompt Get | 智能工程 |

## 3. 保留清单

- 信息检索：web-search-exa / web-search-serp / web-fetch / content-extract
- 通讯：slack / gmail / inner-message
- Agent 管理：agent.list/create、agent-role.*(4)、agent-model.*(2)、agent-skill.*(2)
- 记忆：memo search/append（authFree）
- 审计：audit.list
- 编排：orchestration ×8
- 会议：meeting ×5
- 需求：requirement ×6（**保留**）
- 元工具：get-tool-schema（authFree）

## 4. 执行步骤

### Step 1 — 删除工具常量
`builtin-tool-definitions.ts`：删除 13 个 `TOOL_ID__*` 常量。

### Step 2 — 删除工具定义
`builtin-tool-catalog.ts`：删除 13 个 import + 13 个 `BUILTIN_TOOLS` 条目。

### Step 3 — 删除 handler 与工具实现
删除 5 个 handler + 2 个 util + 4 个 spec：
- `builtin/engineering-repo-tool-handler.service.ts`（+spec）
- `builtin/engineering-statistics-tool-handler.service.ts`（+spec）
- `builtin/data-collection-tool-handler.service.ts`
- `builtin/discussion-outline-tool-handler.service.ts`（+spec）
- `builtin/prompt-registry-tool-handler.service.ts`（+spec）
- `builtin/engineering-docs-reader.util.ts`
- `builtin/engineering-commit-reader.util.ts`

### Step 4 — 更新分发路由
`tool-execution-dispatcher.service.ts`：删除 5 个 handler 注入、`dispatchRepoToolImplementation` / `dispatchPromptRegistryToolImplementation` / `dispatchDataCollectionToolImplementation` 及 13 个 case。

### Step 5 — 更新模块装配
`tool.module.ts`：删除 5 个 handler 的 import/providers/exports（保留 `PromptRegistryAdminModule`、`RequirementToolHandler`）。

### Step 6 — 更新 barrel export
`builtin/index.ts`：删除 5 个 handler 导出。

### Step 7 — 清理常量引用
`agent.constants.ts`：删除 `TOOL_ID__ENGINEERING_*` 3 个 import + `CODE_DOCS_READER_TOOL_ID` / `CODE_UPDATES_READER_TOOL_ID` / `REPO_READ_TOOL_ID` 3 个常量（已无引用）。

### Step 8 — 更新角色种子
`scripts/seed/role.ts`：
- `executive-lead`：删除 docs_read/docs.write/repo_read/commit_list/statistics.files-run/statistics.docs-heat-run
- `data-analyst`：删除 data-collection.get-source-config/write-record
- 同步删除对应常量 `DATA_COLLECTION_TOOL_IDS` 及不再使用的 ID 引用。

### Step 9 — 更新 seed purge 清单
`scripts/seed/builtin-tool-seed.ts`：将 13 个已删除 ID 加入 `TOOL_IDS_TO_PURGE_ON_SYNC`。

### Step 10 — 清理 dead code
`internal-api-client.service.ts`：删除仅被移除 handler 使用的 `postEngineeringStatistics` / `postDocsHeatRefresh` / `callDiscussionApi`。

### Step 11 — 更新测试
- `tool-execution-dispatcher.service.spec.ts`：移除 5 个 handler mock 与 discussion-outline 用例。

### Step 12 — 校验
`npm run typecheck` + `npm run lint` + 相关 spec。

## 5. 影响点

- 后端：Tools 模块（catalog/dispatcher/module/handler/seed）
- 文档：`docs/feature/AGENT_TOOL.md` 追溯表与工具清单需同步更新
- 无前端改动（前端仅从 `/tools` API 读取，无硬编码 ID）
- 无数据库 schema 改动（仅 seed 数据对齐 + purge 清单）

## 6. 风险与依赖

- `requirement` 工具保留，其依赖的 `internal-api-client.callEiApi` 不可删。
- `prompt-registry` 的 REST 管理模块（`PromptRegistryAdminModule`）保留，仅删除 MCP 工具 handler。
- 历史数据库中可能残留已删除工具记录，由 `TOOL_IDS_TO_PURGE_ON_SYNC` 在 seed 时清理。

## 7. 验收标准

- [ ] 53 个内置工具收敛为 40 个（53 - 13）。
- [ ] `typecheck` / `lint` 通过，无未使用 import/变量告警。
- [ ] dispatcher 对已删除工具 ID 抛 `Tool implementation not found`。
- [ ] 角色 seed 不再引用已删除工具。
- [ ] 相关 spec 全绿。
