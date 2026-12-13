# Plan: seagull 集中编号登记工具（number.reserve）+ 文件回退协议

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0294 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（工具落 `builtin.work.*`；同时服务 docs plan/requirement 编号） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-12-11 |

## 2. 背景

plan / requirement 的全局编号（`PLAN-<NNNN>`、`REQ-<NNNN>`）目前**纯文档化**，唯一来源是 `docs/plan/_INDEX.md`（当前 max `PLAN-0293`）与 `docs/requirement/_INDEX.md`（当前 max `REQ-0221`）。

per-plan 分支改造（PLAN-0288）只给 plan 编号加了「在 `main` 上 reservation commit」的防撞号机制，requirement 没有。但**两者都依赖同一个前提：`main` 是共享且每次 reservation 都 push 远端**。而现实是：

- 一个项目多人参与，plan 来自不同员工的 workspace（各自 clone）；
- `main` 的 reservation 只是本地 commit，**不 push 远端**（不便为每个 plan 都 push 主分支）。

于是版本库里的 `_INDEX.md` 做不了跨 workspace 的串行登记，并行 plan 仍会撞号。需要**一个跨 workspace 的集中权威编号源**；同时保留「无 seagull 工具时的文件登记」作为降级路径。

## 3. 目标

1. seagull 提供 `builtin.work.number.reserve` 工具，**按项目（projectId）原子分配** plan / requirement 编号，计数器落在 `projects` 集合（MongoDB 原子自增），保证跨 workspace、跨并发唯一单调；**agent bot 只能对自己绑定项目 reserve**。
2. 编号按项目隔离，数据落在项目数据上；支持可选 `init`（当前可用值：`init` 大于已用最大编号时回填到 `init`、从 `init` 起分配）。
3. agent **无 seagull 编号工具**时回退文件登记（`_INDEX.md` max+1，best-effort）；merge / review 时兜底去重。
4. 规则文档口径统一：集中编号优先 + 文件回退，并更新 `REQUIREMENT.md` / `PLAN.md` / `GIT_WORKFLOW.MD` / `INDEX.md`、根 `AGENTS.md`、两个 `_INDEX.md` 头部，以及 `seagull-bot-rd-worker` skill。

## 4. 执行步骤

1. [ ] `projects` 集合加 `planSeq` / `reqSeq` 两个计数字段（缺省 0）。
2. [ ] root backend `ProjectsService` 加 `reserveNumber` 原子分配方法（pipeline update）+ 内部端点 `POST /api/projects/:id/reserve-number`。
3. [ ] agents 侧注册 builtin 工具 `builtin.work.number.reserve`（definition + catalog + handler + dispatcher + module），handler 解析调用方项目并鉴权限制（仅自己绑定项目），经 `InternalApiClient` 调 root 端点；MCP `tools/call` 暴露。
4. [ ] 补并发 / 幂等 / init / 格式化单测 + 接口测试。
5. [ ] 更新规则文档（含根 `AGENTS.md`）、两个 `_INDEX.md` 头部与 `seagull-bot-rd-worker` skill，写「集中编号优先 + 文件回退」协议。
6. [ ] 收尾：文档注明 seagull 项目首次用 `init` 引导（plan=293 / req=221）。

## 5. 文件级实施指导

### 5.1 REQ-0222（后端工具）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/src/shared/schemas/project.schema.ts`（修改） | `projects` 集合加计数字段 | 加 `@Prop({ default: 0 }) planSeq: number;`、`@Prop({ default: 0 }) reqSeq: number;` | 项目文档含 `planSeq`/`reqSeq`，缺省 0 |
| `app/backend/src/modules/projects/projects.service.ts`（修改） | 新增 `reserveNumber`（root backend 拥有 `projects` 集合，原子性在此保证） | `reserveNumber(projectId, kind, count, init)`：`field = kind==='plan' ? 'planSeq' : 'reqSeq'`；`findOneAndUpdate({_id: projectId}, [{ $set: { [field]: { $add: [{ $max: [{ $add: [{ $ifNull: ['$'+field, 0] }, 1] }, init ?? 0] }, count - 1] } } }], { new: true })`；返回 `{ projectId, kind, startSeq, endSeq, numbers }` | 首次 `init=222,count=1` → 返回 `REQ-0222`；`init` 大于已用最大值时回填、否则自增；并发不重复 |
| `app/backend/src/modules/projects/projects.controller.ts`（修改） | 新增内部端点 | `POST /api/projects/:id/reserve-number`，body `{ kind, count?, init? }`，内部鉴权（签名上下文，null 视为内部） | 内部调用可分配编号 |
| `app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts`（修改） | 加 `reserveNumber` 封装 | `reserveNumber(projectId, { kind, count?, init? })` → `callApi({ method:'POST', url: \`${backendBaseUrl}/projects/${projectId}/reserve-number\`, body, context: { actorId } })` | 调通 root 端点 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-definitions.ts`（修改） | 加工具 ID 常量 | `export const TOOL_ID__NUMBER_RESERVE = 'builtin.work.number.reserve';` | 编译通过 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts`（修改） | 加 catalog 条目，`builtinForAllBots: true`、`requiredPermissions: []` | inputSchema：`{ type:'object', required:['kind'], additionalProperties:false, properties:{ kind:{type:'string', enum:['plan','requirement']}, count:{type:'number', default:1}, init:{type:'number'}, projectId:{type:'string'} } }`（`projectId` 可选，缺省用调用方绑定项目） | `tools/list` 能列出，schema 归一化正确 |
| `app/backend/apps/agents/src/modules/tools/builtin/number-tool-handler.service.ts`（新增） | **解析调用方项目 + 鉴权限制**，再调 root 端点 | `reserve(parameters, agentId, executionContext?)`：① project key（`executionContext.auth.mode==='project-api-key'`）用 `auth.projectId`；否则按 `agentId` 查 `agent.projectId`；② 未绑定项目 → 报错；③ `parameters.projectId` 若传且 ≠ 调用方项目 → 报错；④ `InternalApiClient.reserveNumber(projectId, {kind,count,init})` 返回 `{projectId, kind, numbers}` | bot 只能 reserve 自己绑定项目；project key 限定其项目 |
| `app/backend/apps/agents/src/modules/tools/builtin/index.ts`（修改） | 导出 `NumberToolHandler` | barrel 导出 | 编译通过 |
| `app/backend/apps/agents/src/modules/tools/tool-execution-dispatcher.service.ts`（修改） | 注入 handler 并加 case（透传 `executionContext`） | `case TOOL_ID__NUMBER_RESERVE: return this.numberToolHandler.reserve(parameters, agentId, executionContext);` | 调用能路由到 handler |
| `app/backend/apps/agents/src/modules/tools/tool.module.ts`（修改） | 注册 `NumberToolHandler` provider（依赖 `InternalApiClient` + agent model） | `providers: [NumberToolHandler]`；构造注入 `InternalApiClient` + `@InjectModel(Agent.name)` | 服务可注入 |

**契约细节（已定）**：

- **存储**：计数器落在 `projects` 集合两个字段 `planSeq` / `reqSeq`（缺省 0），按项目隔离，数据落在项目数据上（不再用独立 `number_counters` 集合）。
- **鉴权限制**：调用方项目 = project key 的 `auth.projectId`，或 bot key 的 `agent.projectId`（未绑定项目 → 拒绝）；`projectId` 参数可选，若传且与调用方项目不一致 → 拒绝。
- **`init`**（可选，number）：当前可用值（下一个要分配的编号）。`init` 大于已用最大编号时以 `init` 为起点（回填/追赶），否则从已用最大编号 +1 继续（幂等安全，不倒退）。缺省 0（从 0001 起），建议每次传 `init` = `_INDEX.md` 下一个可用编号（max + 1）。
- **`count`**（可选，number）：默认 1，上限 100。
- **编号格式**：`kind='plan'` → `PLAN-{seq}`；`kind='requirement'` → `REQ-{seq}`；`seq` 补零 4 位（超 9999 自然进位）。
- **返回**：`{ projectId, kind, startSeq, endSeq, numbers: [...] }`。

### 5.2 REQ-0223（规则文档 + 回退协议）

| 文件（修改） | 改动要点 | 验收点 |
|---|---|---|
| `docs/rules/REQUIREMENT.md` | §全局编号规则改为：**优先** seagull 编号工具 `builtin.work.number.reserve`（按 projectId）；**无工具时回退**读 `docs/requirement/_INDEX.md` max+1 本地登记（best-effort，可能撞号，merge 时兜底去重） | 口径与 GIT_WORKFLOW.MD 一致 |
| `docs/rules/PLAN.md` | §1 编号规则 + §2.2 step 2/8 同步「集中编号优先 + 文件回退」 | 与 REQUIREMENT.md 口径一致 |
| `docs/rules/GIT_WORKFLOW.MD` | §1.2「编号 reservation」+ §5.1 周期图：编号分配分两条路径——有工具走 `number.reserve`；无工具走 main 文件登记（plan）或本地登记（requirement）+ merge 兜底去重 | 周期图覆盖两条路径 |
| `docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md` | 头部说明补一句「编号由 seagull 编号工具或文件回退分配，`_INDEX.md` 为可追溯镜像」 | 头部说明更新 |
| `docs/rules/INDEX.md` | §1 表里 REQUIREMENT.md / PLAN.md / GIT_WORKFLOW.MD 主题描述微调（可选） | 无失效引用 |
| `AGENTS.md`（根） | 职责三「触发时机」下新增「编号分配」一条：plan/requirement 编号**优先**走 `builtin.work.number.reserve`（按 projectId），**无工具回退** `_INDEX.md` 文件登记（best-effort + merge 兜底去重），细节指向 GIT_WORKFLOW.MD §1.2 | 与 GIT_WORKFLOW.MD 口径一致，无失效引用 |
| `app/data/seed/skills/seagull-bot-rd-worker.md` | §3「文档登记」改为「优先调 `builtin.work.number.reserve`（按 projectId）分配 PLAN/REQ 编号，无工具回退 `_INDEX.md` max+1」；§4.4 可用工具表加 `builtin.work.number.reserve` | 重新 seed 同步后，研发 bot 的编号指导与规则一致 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0222 | 编号计数器（projects 集合 planSeq/reqSeq）+ `builtin.work.number.reserve` 工具（root 端点 + handler + MCP 暴露 + 绑定项目鉴权限制） | [链接](../requirement/REQ-0222_NUMBER_RESERVE_TOOL.md) | done |
| REQ-0223 | 规则文档回退协议更新（REQUIREMENT.md / PLAN.md / GIT_WORKFLOW.MD / 根 AGENTS.md / 两个 `_INDEX.md` 头部 / seagull-bot-rd-worker skill） | [链接](../requirement/REQ-0223_NUMBERING_FALLBACK_RULES.md) | done |

## 7. 关键影响点

- **后端**：root backend projects 模块（schema 字段 + `reserveNumber` + 端点）+ agents 服务（builtin 工具 handler + dispatcher + catalog）。
- **前端**：无。
- **数据库**：`projects` 集合新增 `planSeq` / `reqSeq` 字段（无新集合）。
- **API**：新增 MCP 工具 `builtin.work.number.reserve`（经 `/api/v1/mcp` `tools/call`）+ 内部端点 `POST /api/projects/:id/reserve-number`。
- **文档**：`REQUIREMENT.md` / `PLAN.md` / `GIT_WORKFLOW.MD` / `INDEX.md` / 根 `AGENTS.md` + 两个 `_INDEX.md` 头部 + `seagull-bot-rd-worker` skill（seed）。

## 8. 风险与依赖

- **计数器误初始化**：`init` 传小（小于计数器已用最大值）会被忽略、按自增继续，不会撞号；`init` 传大则会从该值起分配（可能跳号）。缓解：传 `_INDEX.md` 下一个可用编号（max + 1）。
- **回退路径仍会撞号**：无工具时文件登记是 best-effort，merge 时需兜底去重（人工 review 或后续加 `_INDEX.md` 撞号校验脚本）。
- **projectId 校验**：项目由鉴权上下文解析（bot 的 `agent.projectId` / project key 的 `auth.projectId`），reserve 端点按 `_id` 更新项目文档，天然保证项目存在；未绑定项目的 bot 直接拒绝。
- **计数器与 `_INDEX.md` 可能短暂不一致**：工具先分配、`_INDEX.md` 后登记并 commit；若分配后未登记，`_INDEX.md` 会滞后。缓解：拿到编号后立即登记并 commit（规则里强调）。

## 9. 备注

- 编号工具只服务 **docs 的 plan/requirement 编号**（`PLAN-<NNNN>` / `REQ-<NNNN>`），与工作队列 DB 条目的 `id`（`randomUUID`）是两套 ID，本 plan 不做打通。
- seagull 项目首次引导：`number.reserve({ kind: 'plan', init: 294 })` / `{ kind: 'requirement', init: 222 }`（= 当时 `_INDEX.md` 下一个可用编号；projectId 由调用方绑定项目自动解析，无需显式传）。
- 本项目自身（PLAN-0294 / REQ-0222 / REQ-0223）按**现有文件登记**规则完成（工具尚未实现）。
- **语义变更（2026-12）**：`init` 由「已用最大编号（返回 init+1）」改为「当前可用值（返回 init，且 init 大于已用最大值时回填/追赶）」，使脱节计数器可自愈；对应实现见 `projects.service.ts` 的 `reserveNumber`。
