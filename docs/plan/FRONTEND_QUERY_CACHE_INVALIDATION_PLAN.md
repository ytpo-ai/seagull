# Plan: 前端查询缓存失效统一治理

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0305 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md)（跨 AGENT_SKILL / AGENT_MODEL_CHANNEL / AGENT_TOOL / FOUNDATION_EMPLOYEE） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-b6f22146-d246-447a-86b0-c5034f5626ee |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-12-22 |

## 2. 背景

前端普遍存在「写操作后数据不更新」问题：修改后端数据后，前端相关页面/抽屉仍展示旧缓存，需手动刷新页面才能看到新内容。典型现象：

1. **同步 skill 后**，重新打开 skill 详情仍显示旧正文（`syncDocsMutation` 未失效 `skill-detail` 查询）。
2. **修改渠道（如「deepseek官方」添加模型）后**，打开 bot 编辑，渠道下拉仍显示旧渠道/旧模型数（`providers-active` 查询从未被失效）。

根因（已逐条排查核实）：

1. **全局 `staleTime: 5 分钟`**（`app/frontend/src/App.tsx`）——5 分钟内数据被视为「新鲜」，切换页面/打开抽屉不重取。
2. **写操作 mutation 未 invalidate 全部相关查询**——多处 mutation 的 `onSuccess` 漏掉了关联 query key。
3. **同一后端资源用多个不同 query key**——如 `providerService.list` 同时被 `providers` / `providers-paged` / `providers-active` / `internal-channels` 四个 key 取，失效其一不影响其它。

## 3. 目标

治本：建立「查询 key 常量 + 资源域失效工具」的统一机制，所有 mutation 统一走资源域失效，杜绝漏失效；同时收紧全局 `staleTime`，对详情/编辑类查询显式重取，从根上消除「新鲜缓存」造成的感知延迟。

## 4. 执行步骤

1. [ ] 新增 `src/lib/queryKeys.ts`：域分层查询 key 常量 + `invalidate.<domain>` 资源域失效工具（基于 react-query v3 前缀匹配：域前缀 = key 首段）。
2. [ ] `src/App.tsx`：全局 `staleTime` 由 5 分钟收紧为 60 秒；详情/编辑类查询显式 `staleTime: 0`（`refetchOnMount: 'always'`）。
3. [ ] 迁移各页 `useQuery` 到 `queryKeys` 常量（按 §5 映射表统一「同域同前缀」）。
4. [ ] 迁移各页 `useMutation` 的失效调用到 `invalidate.<domain>` 工具，补齐已知缺失失效（A/B/C1-C10，见 §5）。
5. [ ] 质量检查：`pnpm build`（tsc + vite build）通过；按验收清单手测关键链路无回归。

## 5. 文件级实施指导

### 5.1 新增 `src/lib/queryKeys.ts`（核心）

定义域分层常量 + 资源域失效工具。**域前缀 = key 首段**，`invalidateQueries(prefix)` 即可命中同域全部查询（字符串 key 或数组首段）。约定：

```ts
// 关键数据结构 / 接口契约（示意）
export const queryKeys = {
  providers: {
    all: 'providers',                                   // providerService.list
    paged: (p) => ['providers', 'paged', ...p],
    active: ['providers', 'active'],                    // providerService.listActive
    presets: ['providers', 'presets'],                  // providerService.getPresets
    internalChannels: ['providers', 'internal-channels'],// 原 internal-channels
  },
  models: {
    available: 'models',                                // modelService.getAvailableModels
    search: (p) => ['models', 'search', ...p],
    providers: (family) => ['models', 'providers', family],
    families: ['models', 'families'],
    whitelist: ['models', 'whitelist'],
    accessedCount: ['models', 'accessed-count'],        // 原 accessed-model-count
    byIds: (ids) => ['models', 'by-ids', ids],
  },
  tools: {
    all: 'tools',                                       // toolService.getTools（bot 编辑）
    registry: ['tools', 'registry'],                    // 原 tool-registry
    execSummary: ['tools', 'exec-summary'],             // 原 tool-execution-summary
  },
  skills: {
    paged: (p) => ['skills', 'paged', ...p],
    all: ['skills', 'all'],                             // 原 skills-all
    active: ['skills', 'active'],                       // 原 skills-active
    allAgents: ['skills', 'all-agents'],                // 原 all-skill-agents
    detail: (id) => ['skills', 'detail', id],           // 原 ['skill-detail', id]
  },
  agents: {
    all: 'agents',                                      // agentService.getAgents
    paged: (p) => ['agents', 'paged', ...p],            // 原 ['agents', ...] 分页
    detail: (id) => ['agents', 'detail', id],           // 原 ['agent-detail', id]
  },
  roles: {
    all: ['roles', 'all'],                              // agentService.getRoles('all')（原 agentBusinessRoles / agent-roles）
    hr: ['roles', 'hr'],                                // hrService.getRoles（原 hr-agent-roles）
    toolPermissionSets: ['roles', 'tool-permission-sets'], // 原 agentToolPermissionSets
  },
  employees: {
    all: 'employees',                                   // employeeService.getEmployees
    organization: ['employees', 'organization'],        // 原 employees-organization
    human: ['employees', 'human'],                      // 原 employees-human
  },
  projects: { all: 'projects', detail: (id) => ['projects', 'detail', id], apiKeys: (id) => ['projects', 'api-keys', id] },
  apiKeys: { all: 'api-keys', stats: ['api-keys', 'stats'] },
} as const;

export function invalidateProviders(qc) { qc.invalidateQueries('providers'); qc.invalidateQueries('models'); } // 渠道变更影响「内部渠道筛选」「已接入模型」统计
export function invalidateModels(qc) { qc.invalidateQueries('models'); }
export function invalidateTools(qc) { qc.invalidateQueries('tools'); }
export function invalidateSkills(qc) { qc.invalidateQueries('skills'); }
export function invalidateAgents(qc) { qc.invalidateQueries('agents'); }
export function invalidateRoles(qc) { qc.invalidateQueries('roles'); } // 角色变更连带 toolPermissionSets
export function invalidateEmployees(qc) { qc.invalidateQueries('employees'); }
export function invalidateProjects(qc) { qc.invalidateQueries('projects'); }
export function invalidateApiKeys(qc) { qc.invalidateQueries('api-keys'); }
```

> 注：`agents` 域与 `agent-detail`（原 `AGENT_DETAIL_QUERY_KEYS.detail`）统一到 `['agents', 'detail', id]`，使 `invalidateAgents` 一并覆盖详情。`AGENT_DETAIL_QUERY_KEYS` 保留为 `queryKeys` 的别名重导出，避免大范围改动 agent-detail 内部引用。

### 5.2 query key 迁移映射表（旧 → 新）

| 旧 key | 新 key | 影响文件 |
|---|---|---|
| `providers` | `queryKeys.providers.all` | Providers.tsx / useAgentDetail.ts |
| `providers-paged` | `queryKeys.providers.paged(...)` | Providers.tsx |
| `providers-active` | `queryKeys.providers.active` | EditAgentModal.tsx / CreateAgentModal.tsx / Agents.tsx |
| `provider-presets` | `queryKeys.providers.presets` | Providers.tsx |
| `internal-channels` | `queryKeys.providers.internalChannels` | Models.tsx |
| `models` | `queryKeys.models.available` | useAgentListData.ts |
| `model-search` | `queryKeys.models.search(...)` | Models.tsx / Providers.tsx |
| `model-providers` | `queryKeys.models.providers(...)` | Models.tsx / Providers.tsx |
| `model-families` | `queryKeys.models.families` | Models.tsx / Providers.tsx |
| `provider-whitelist` | `queryKeys.models.whitelist` | Models.tsx |
| `accessed-model-count` | `queryKeys.models.accessedCount` | Providers.tsx |
| `models-by-ids` | `queryKeys.models.byIds(...)` | Providers.tsx |
| `tools` | `queryKeys.tools.all` | useAgentListData.ts |
| `tool-registry` | `queryKeys.tools.registry` | Tools.tsx |
| `tool-execution-summary` | `queryKeys.tools.execSummary` | Tools.tsx |
| `skills-paged` | `queryKeys.skills.paged(...)` | Skills.tsx |
| `skills-all` | `queryKeys.skills.all` | WorkQueue.tsx / Skills.tsx |
| `skills-active` | `queryKeys.skills.active` | EditAgentModal.tsx |
| `all-skill-agents` | `queryKeys.skills.allAgents` | Skills.tsx |
| `skill-detail` | `queryKeys.skills.detail(id)` | Skills.tsx |
| `agents`（分页数组） | `queryKeys.agents.paged(...)` | useAgentListData.ts |
| `agent-detail` | `queryKeys.agents.detail(id)` | constants.ts / useAgentDetail.ts |
| `agentBusinessRoles` | `queryKeys.roles.all` | useAgentListData.ts / ProjectDetail.tsx |
| `agent-roles` | `queryKeys.roles.all` | Skills.tsx |
| `hr-agent-roles` | `queryKeys.roles.hr` | HRManagement.tsx |
| `agentToolPermissionSets` | `queryKeys.roles.toolPermissionSets` | useAgentListData.ts / HRManagement.tsx |
| `employees-organization` | `queryKeys.employees.organization` | Agents.tsx / ProjectDetail.tsx / ProjectForm.tsx |
| `employees-human` | `queryKeys.employees.human` | WorkQueue.tsx |

### 5.3 逐文件改动要点

| 文件（修改） | 改动要点 | 验收点 |
|---|---|---|
| `src/lib/queryKeys.ts`（新增） | 见 §5.1 | 编译通过；`invalidateProviders` 能同时失效 `providers` / `providers-active` / `internal-channels` / `accessed-model-count` |
| `src/App.tsx` | `staleTime: 5*60*1000` → `60*1000`；默认保留 `refetchOnWindowFocus: true` | 全局「新鲜窗口」降到 1 分钟 |
| `src/pages/Skills.tsx` | key 迁移；`syncDocsMutation`/`detectChangesMutation` 的 onSuccess 补 `invalidateSkills(qc)`（覆盖 `skill-detail`）；详情 query `['skill-detail', id]` 加 `staleTime: 0` | 同步后重开详情立即显示新正文（症状 A） |
| `src/pages/Providers.tsx` | key 迁移；`invalidate()` 改用 `invalidateProviders(qc)`（补 `providers-active`、`accessed-model-count`、`internal-channels`） | 改渠道后 bot 编辑渠道下拉即时刷新（症状 B） |
| `src/pages/Models.tsx` | key 迁移；模型增删改 onSuccess 补 `invalidateModels(qc)`（覆盖 `models` 可用列表、`model-providers`、`model-families`） | 改模型后 bot 编辑模型下拉即时刷新（C1） |
| `src/pages/Tools.tsx` | key 迁移；工具改动 onSuccess 补 `invalidateTools(qc)`（覆盖 `tools`） | 改工具后 bot 编辑工具列表即时刷新（C2） |
| `src/pages/HRManagement.tsx` | key 迁移；角色改动 onSuccess 用 `invalidateRoles(qc)`（覆盖 `roles.all`/`hr`/`toolPermissionSets`） | 改角色后 bot 编辑/Skill 抽屉角色下拉即时刷新（C3） |
| `src/pages/EmployeeManagement.tsx` | key 迁移；员工改动 onSuccess 补 `invalidateEmployees(qc)`（覆盖 `employees-organization`） | 改员工后组织树即时刷新（C4） |
| `src/components/agents/hooks/useAgentListData.ts` | key 迁移（`models`/`tools`/`roles`/`agents`）；`refreshAgents` 改用 `invalidateAgents` + `invalidateRoles` | bot 列表/编辑数据源统一 |
| `src/components/agents/EditAgentModal.tsx` / `CreateAgentModal.tsx` | `providers-active` → `queryKeys.providers.active`；`skills-active` → `queryKeys.skills.active` | 编辑 bot 时渠道/技能为最新 |
| `src/pages/Agents.tsx` | `providers-active`/`employees-organization` key 迁移 | 列表页数据源统一 |
| `src/components/agent-detail/constants.ts` / `useAgentDetail.ts` | `AGENT_DETAIL_QUERY_KEYS.detail` 指向 `queryKeys.agents.detail`（别名重导出）；详情 query 加 `staleTime: 0` | 列表页编辑后进详情不显示旧数据（C10） |
| `src/pages/WorkQueue.tsx` | `skills-all` → `queryKeys.skills.all` | 数据源统一 |
| `src/pages/Dashboard.tsx` / `src/pages/HrEvaluations.tsx`（低优先，可单列） | Dashboard 各查询改走 queryKeys；HrEvaluations 批量评估完成后 `invalidateAgents`+补 HR 看板失效（C8/C9） | HR 看板/仪表盘即时刷新 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0259 | 前端查询缓存失效统一治理（query key 常量 + 资源域失效 + staleTime 收紧 + 补齐缺失失效） | [链接](../requirement/REQ-0259_FRONTEND_QUERY_CACHE_INVALIDATION.md) | draft |

## 7. 关键影响点

- **后端**：无改动（纯前端）。
- **前端**：`app/frontend/src` 下约 16 个文件；新增 1 个 `src/lib/queryKeys.ts`。
- **数据库**：无。
- **API**：无新增/变更；仅复用现有接口。
- **文档**：更新 `docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md`；development 阶段落 `docs/development/REQ-0259_DEVELOPMENT.md`。

## 8. 风险与依赖

- **风险 1（回归面大）**：key 迁移涉及约 40 处 `useQuery`/`invalidateQueries`，需逐处替换且保证前缀匹配语义不变。缓解：严格按 §5.2 映射表迁移，`pnpm build`（tsc）兜底类型检查。
- **风险 2（staleTime 收紧增加请求量）**：全局 60s 会让窗口聚焦/重挂载更频繁触发重取。缓解：详情/编辑类用 `staleTime: 0` 精确覆盖，列表类仍保留 60s，整体请求增量可控。
- **依赖**：react-query v3（已装），前缀匹配语义为 v3 行为，无需升级。
- **注意**：本次为纯前端修复，不改 Agent 执行器代码（符合功能边界红线）。

## 9. 备注

- 已发现的缺失失效清单（用于验收比对）：A（skill 同步→详情）、B（渠道→bot 编辑）、C1（模型→bot 编辑）、C2（工具→bot 编辑）、C3（角色→bot 编辑/Skill）、C4（员工→组织树）、C5（渠道→模型页内部渠道筛选）、C6（skill→bot 编辑技能）、C7（渠道→已接入模型统计）、C8（评估→HR 看板）、C9（任意→仪表盘）、C10（列表编辑→详情）。
