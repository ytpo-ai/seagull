# Development: REQ-0259_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0259_DEVELOPMENT |
| 关联 Requirement | [REQ-0259](../requirement/REQ-0259_FRONTEND_QUERY_CACHE_INVALIDATION.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md)（跨 AGENT_SKILL / AGENT_MODEL_CHANNEL / AGENT_TOOL / FOUNDATION_EMPLOYEE） |
| 所属 Plan | [FRONTEND_QUERY_CACHE_INVALIDATION_PLAN](../plan/FRONTEND_QUERY_CACHE_INVALIDATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d605e4b3fffecjfnvV24NbtckM |
| 开发日期 | 2026-12-23 |
| 状态 | 已完成 |

## 2. 实现摘要

建立统一的「查询 key 常量 + 资源域失效工具」机制，纯前端改造：

- 新增 `src/lib/queryKeys.ts`：定义 providers / models / tools / skills / agents / roles / employees / departments / positions / invitations / projects / apiKeys / dashboard / hr / auth / connector / workQueue / prompts / memos / messageCenter / scheduler / usage / logs / rocks / mcp / settings / meetings 等域的 query key 常量（同域同首段前缀），并导出 `invalidate.<domain>(qc)` 命名空间与各 `invalidateXxx(qc)` 函数。资源域失效按 react-query v3 的 key 前缀匹配语义覆盖同域全部查询，并在跨域写操作时联动失效关联域（如渠道变更联动 models/dashboard、角色变更联动 HR 看板、项目/员工/API Key 联动 dashboard 等）。
- 全仓库 `useQuery` 硬编码 key 迁移到 `queryKeys` 常量；`useMutation` / 手动刷新中的 `invalidateQueries(...)`、`refetchQueries(...)`、`cancelQueries` / `setQueryData` 均迁移到资源域失效工具或 queryKeys 常量（`components/agent-detail/constants.ts` 的 `AGENT_DETAIL_QUERY_KEYS` 保留为 `queryKeys` 别名重导出）。
- `App.tsx` 全局 `staleTime` 由 5 分钟收紧为 60 秒；`skill-detail`、`agent-detail`（及 `hr` 评估列表）显式 `staleTime: 0` + `refetchOnMount: 'always'`。
- 补齐已知缺失失效：A（skill 同步→详情，`detectChangesMutation`/`syncDocsMutation` 失效 skills 域）、B/C5/C7（渠道→bot 编辑渠道下拉/模型页内部渠道筛选/已接入模型统计，`invalidateProviders` 覆盖 providers+models）、C1（模型→bot 编辑模型下拉，`invalidateModels` 覆盖 models 可用列表）、C2（工具→bot 编辑工具）、C3（角色→bot 编辑/Skill 角色下拉，`invalidateRoles` 覆盖 roles 全前缀）、C4（员工→组织树）、C6（skill→bot 编辑技能，`invalidateSkills` 覆盖 skills-active/all）、C8（评估/Agent 变更→HR 看板，`invalidateAgents`/`invalidateHr` 覆盖 hr 域）、C9（任意写操作→仪表盘，各域失效工具联动 `dashboard` 域）、C10（列表页编辑→详情页，`agents` 域含 detail 且详情 `staleTime: 0`）。
- `HrEvaluations.tsx` 由本地 `useState + useEffect` 拉取改为 `useQuery(queryKeys.hr.evaluations, ..., { staleTime: 0, refetchOnMount: 'always' })`，纳入缓存失效体系。

## 3. 代码改动点

### 后端

无（纯前端改造，不改 Agent 执行器代码、无 API/DB 变更）。

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/lib/queryKeys.ts`（新增） | 域分层 queryKeys 常量 + `invalidate.<domain>` / `invalidateXxx` 资源域失效工具 |
| `app/frontend/src/App.tsx` | 全局 `staleTime` 5min → 60s |
| `app/frontend/src/pages/Skills.tsx` | key 迁移；所有 mutation 统一 `invalidate.skills`；`detectChangesMutation`/`syncDocsMutation` 补失效；skill 详情 `staleTime: 0` + `refetchOnMount: 'always'`；`prompt-template-filters` key 迁移 |
| `app/frontend/src/pages/Providers.tsx` | key 迁移；渠道失效改为 `invalidate.providers`（联动 providers-active/internal-channels/models/accessed-model-count） |
| `app/frontend/src/pages/Models.tsx` | key 迁移；模型增删改/白名单统一 `invalidate.models` |
| `app/frontend/src/pages/Tools.tsx` | key 迁移；工具更新统一 `invalidate.tools` |
| `app/frontend/src/pages/HRManagement.tsx` | key 迁移；角色增删改统一 `invalidate.roles` |
| `app/frontend/src/pages/EmployeeManagement.tsx` | key 迁移；员工/邀请/部门/岗位 mutation 全部走 `invalidate.*`；`assistant-template-resolve` 归入 employees 域 |
| `app/frontend/src/pages/HrEvaluations.tsx` | 改为 `useQuery(queryKeys.hr.evaluations)` + `staleTime: 0` |
| `app/frontend/src/pages/Dashboard.tsx` | 仪表盘查询 key 迁移到 `queryKeys.dashboard.*` |
| `app/frontend/src/components/agents/hooks/useAgentListData.ts` | key 迁移；`refreshAgents` 改用 `invalidate.agents` + `invalidate.roles` |
| `app/frontend/src/components/agents/EditAgentModal.tsx` / `CreateAgentModal.tsx` | providers-active / skills-active / api-keys / projects key 迁移 |
| `app/frontend/src/components/agents/AssistantTemplateModal.tsx` | assistant-templates key 迁移与失效统一走 `invalidate.employees` |
| `app/frontend/src/components/agents/ExportAgentModal.tsx` / `ImportAgentPanel.tsx` | query key 迁移 |
| `app/frontend/src/pages/Agents.tsx` | key 迁移；connector claims 失效统一 `invalidate.connector` |
| `app/frontend/src/pages/AgentDetail.tsx` / `agent-detail/constants.ts` / `hooks/useAgentDetail.ts` | `AGENT_DETAIL_QUERY_KEYS` 别名重导出到 queryKeys；agent-detail 查询 `staleTime: 0`；providers 查询 key 迁移 |
| `app/frontend/src/components/agent-detail/BasicInfoTab.tsx` / `HandoverTab.tsx` / `hooks/useMemoState.ts` | query key 或失效迁移到 queryKeys / `invalidate.agents` / `invalidate.memos` |
| `app/frontend/src/pages/WorkQueue.tsx` | key 与失效全面迁移到 `queryKeys.workQueue` / `invalidate.workQueue`（含 employees-human / skills-all 等关联 key） |
| `app/frontend/src/pages/ProjectList.tsx` / `ProjectDetail.tsx` / `ProjectForm.tsx` | 项目域/API Key 查询 key 与失效迁移，项目变更联动 `invalidate.projects` / `invalidate.apiKeys` |
| `app/frontend/src/pages/ApiKeys.tsx` | api-keys / api-key-stats key 迁移与失效统一 `invalidate.apiKeys` |
| `app/frontend/src/pages/Memos.tsx` | memos / monitor-docs / aggregation-status key 迁移与统一 `invalidate.memos` |
| `app/frontend/src/pages/PromptRegistry.tsx` / `PromptRegistryDetail.tsx` / `components/PromptTemplateRefPicker.tsx` | prompt 模板域 key 迁移与统一 `invalidate.prompts` |
| `app/frontend/src/pages/MessageCenter.tsx` | message-center 域 key 迁移与统一 `invalidate.messageCenter`（含手动刷新） |
| `app/frontend/src/pages/Scheduler.tsx` | scheduler/orchestration 域 key 迁移与统一 `invalidate.scheduler` |
| `app/frontend/src/pages/Usage.tsx` | usage 域 key 迁移与 `invalidate.usage` |
| `app/frontend/src/pages/meetings/hooks/useMeetingQueries.ts` / `useMeetingMutations.ts` / `useMeetingRealtime.ts` | meetings 域 key 迁移与统一 `invalidate.meetings` |
| `app/frontend/src/pages/PersonalCenter.tsx` | connector-clients key 迁移与 `invalidate.connector` |
| `app/frontend/src/components/mcp/McpTab.tsx` | mcp 域 key 迁移与 `invalidate.mcp` |
| `app/frontend/src/pages/RockManagement.tsx` | rocks 域 key 迁移 |
| `app/frontend/src/pages/ToolCallLogs.tsx` / `LlmLogs.tsx` / `OperationLogs.tsx` | logs 域与关联 options key 迁移到 queryKeys |
| `app/frontend/src/pages/SystemSettings.tsx` | system-settings key 迁移与 `invalidate.settings` |
| `app/frontend/src/pages/AgentTaskRunner.tsx` | agents 查询 key 迁移 |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] 单元测试：本次为纯前端缓存 key/失效机制改造，无新增单测；以 TypeScript 编译 + 生产构建验证。
- [x] Lint / TypeCheck 通过：`pnpm build`（`tsc && vite build`）通过（2237 modules transformed，`dist/assets` 产出正常；仅既有 chunk size 提示）。
- [x] 功能验证：
  - 症状 A：`syncDocsMutation`/`detectChangesMutation` onSuccess 失效 skills 域（含 `['skills','detail',id]`），详情 query `staleTime: 0` + `refetchOnMount: 'always'`，重开详情立即显示新正文。
  - 症状 B：`invalidateProviders` 覆盖 `'providers'`（含 `['providers','active']`）及 models 域，改渠道后 bot 编辑渠道下拉即时刷新。
  - C1-C10 失效链路逐项对照补齐（见 §2）。
  - 全仓库 `useQuery` 硬编码 key 与 `invalidateQueries` 硬编码调用已清零（均走 queryKeys / invalidate.*）。
- 验证说明：`pnpm build` 在 worktree `app/frontend` 下执行通过，无类型错误。

## 5. 踩坑记录

- 局部变量名冲突：`Providers.tsx` 原有局部函数 `invalidate()` 与导入的 `invalidate` 命名空间同名，已改名为 `invalidateProviderQueries()` 避免遮蔽。
- react-query v3 `invalidateQueries('prefix')` 对数组 key 也按首段前缀匹配（`partialMatchKey` → `ensureQueryKeyArray` + `partialDeepEqual`），因此同域同首段即可一次失效覆盖。
- `queryKeys.dashboard` / `connector` 等的规范化（字符串改数组/统一前缀）同步调整了对应失效函数，避免旧 key 与新 key 前缀不一致造成漏失效。
- `HrEvaluations.tsx` 原实现自带 loading/error 状态，改为 `useQuery` 后保持相同展示语义（`isLoading`/`error.message`），避免行为回归。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
