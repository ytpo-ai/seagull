# Plan: seagull 集中编号登记工具（number.reserve）+ 文件回退协议

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0294 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md)（工具落 `builtin.work.*`；同时服务 docs plan/requirement 编号） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 优先级 | high |
| 创建日期 | 2026-12-11 |

## 2. 背景

plan / requirement 的全局编号（`PLAN-<NNNN>`、`REQ-<NNNN>`）目前**纯文档化**，唯一来源是 `docs/plan/_INDEX.md`（当前 max `PLAN-0293`）与 `docs/requirement/_INDEX.md`（当前 max `REQ-0221`）。

per-plan 分支改造（PLAN-0288）只给 plan 编号加了「在 `main` 上 reservation commit」的防撞号机制，requirement 没有。但**两者都依赖同一个前提：`main` 是共享且每次 reservation 都 push 远端**。而现实是：

- 一个项目多人参与，plan 来自不同员工的 workspace（各自 clone）；
- `main` 的 reservation 只是本地 commit，**不 push 远端**（不便为每个 plan 都 push 主分支）。

于是版本库里的 `_INDEX.md` 做不了跨 workspace 的串行登记，并行 plan 仍会撞号。需要**一个跨 workspace 的集中权威编号源**；同时保留「无 seagull 工具时的文件登记」作为降级路径。

## 3. 目标

1. seagull 提供 `builtin.work.number.reserve` 工具，**按项目（projectId）原子分配** plan / requirement 编号，MongoDB 计数器保证跨 workspace、跨并发唯一单调。
2. 编号按项目隔离，数据落在项目数据上；支持可选 `init` 初始化计数器（`init` = 已用最大编号，返回 `init+1` 起）。
3. agent **无 seagull 编号工具**时回退文件登记（`_INDEX.md` max+1，best-effort）；merge / review 时兜底去重。
4. 规则文档口径统一：集中编号优先 + 文件回退，并更新 `REQUIREMENT.md` / `PLAN.md` / `GIT_WORKFLOW.MD` / `INDEX.md`、根 `AGENTS.md`、两个 `_INDEX.md` 头部，以及 `seagull-bot-rd-worker` skill。

## 4. 执行步骤

1. [ ] 新增 `number_counter` schema（`{ projectId, kind, seq }`，唯一索引 `{ projectId, kind }`），落 MongoDB。
2. [ ] 实现 `number.reserve` 服务：原子自增（pipeline update）+ `init` 初始化 + 编号格式化（`PLAN-`/`REQ-` + 补零 4 位）。
3. [ ] 注册 builtin 工具 `builtin.work.number.reserve`（definition + catalog + handler + dispatcher + module），经 MCP `tools/call` 暴露。
4. [ ] 补并发 / 幂等 / init / 格式化单测 + 接口测试。
5. [ ] 更新规则文档（含根 `AGENTS.md`）、两个 `_INDEX.md` 头部与 `seagull-bot-rd-worker` skill，写「集中编号优先 + 文件回退」协议。
6. [ ] 收尾：文档注明 seagull 项目首次用 `init` 引导（plan=293 / req=221）。

## 5. 文件级实施指导

### 5.1 REQ-0222（后端工具）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/number-counter.schema.ts`（新增） | 计数器集合。`projectId` + `kind` 联合唯一 | Schema：`{ projectId: string(required), kind: enum['plan','requirement'](required), seq: number(default 0) }`，collection `number_counters`，唯一索引 `{ projectId: 1, kind: 1 }` | 同 `(projectId, kind)` 只能存在一条 |
| `app/backend/apps/agents/src/modules/work-queue/number-reserve.service.ts`（新增） | 原子分配服务。用 **pipeline update** 一次覆盖 insert/existing，避免 `$inc`+`$setOnInsert` 同字段冲突 | `reserve({ projectId, kind, count?, init? }): Promise<{ projectId, kind, startSeq, endSeq, numbers: string[] }>`。实现：`findOneAndUpdate({projectId, kind}, [ { $set: { seq: { $add: [ { $ifNull: ['$seq', init ?? 0] }, count ] } } } ], { upsert: true, new: true })` | 首次 `init=221,count=1` → `seq=222`，返回 `REQ-0222`；再次 `count=1` → `REQ-0223`；并发调用编号不重复 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-definitions.ts`（修改） | 加工具 ID 常量 | `export const TOOL_ID__NUMBER_RESERVE = 'builtin.work.number.reserve';` | 编译通过 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts`（修改） | 加 catalog 条目。`builtinForAllBots: true`（编号是基础能力，低风险）、`requiredPermissions: []` | inputSchema：`{ type:'object', required:['projectId','kind'], additionalProperties:false, properties:{ projectId:{type:'string'}, kind:{type:'string', enum:['plan','requirement']}, count:{type:'number', default:1}, init:{type:'number'} } }` | `tools/list` 能列出该工具，schema 归一化正确 |
| `app/backend/apps/agents/src/modules/tools/builtin/number-tool-handler.service.ts`（新增） | 薄封装，透传 `number-reserve.service` | `reserve(parameters, agentId?): Promise<any>` → 校验 `projectId`/`kind` 非空，返回 `{ projectId, kind, numbers }` | `tools/call` 返回编号数组 |
| `app/backend/apps/agents/src/modules/tools/builtin/index.ts`（修改） | 导出 `NumberToolHandler` | barrel 导出 | 编译通过 |
| `app/backend/apps/agents/src/modules/tools/tool-execution-dispatcher.service.ts`（修改） | 注入 handler 并加 case | `case TOOL_ID__NUMBER_RESERVE: return this.numberToolHandler.reserve(parameters, agentId);` | 调用能路由到 handler |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.module.ts`（修改） | 注册 schema + provider | `MongooseModule.forFeature([{ name: NumberCounter.name, schema: NumberCounterSchema }])` + `providers: [NumberReserveService]` | 服务可注入 |
| `app/backend/apps/agents/src/modules/work-queue/number-reserve.controller.ts`（新增，可选） | REST 兜底端点，供非 MCP 脚本调用 | `POST /api/v1/numbers/reserve`，内部鉴权（与 work-queue 管理端点一致） | curl 可分配编号 |

**契约细节（已定）**：

- `init`（可选，number）：仅在计数器**首次创建**时生效（`$ifNull` 兜底）；已存在的计数器忽略 `init`（幂等安全，不会误重置）。缺省视为 `0`（从 `0001` 起），但建议首次调用显式传 `init` = 当前 `_INDEX.md` max。
- `count`（可选，number）：一次分配几个，默认 `1`，上限 `100`。
- 编号格式：`kind='plan'` → `PLAN-{seq}`；`kind='requirement'` → `REQ-{seq}`；`seq` 补零到 4 位（超 `9999` 自然进位）。
- 返回：`{ projectId, kind, startSeq, endSeq, numbers: ['REQ-0222', ...] }`。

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
| REQ-0222 | 编号计数器 + `builtin.work.number.reserve` 工具（schema/service/handler/dispatcher/module + MCP 暴露） | [链接](../requirement/REQ-0222_NUMBER_RESERVE_TOOL.md) | draft |
| REQ-0223 | 规则文档回退协议更新（REQUIREMENT.md / PLAN.md / GIT_WORKFLOW.MD / INDEX.md + 两个 `_INDEX.md` 头部） | [链接](../requirement/REQ-0223_NUMBERING_FALLBACK_RULES.md) | draft |

## 7. 关键影响点

- **后端**：新增 counter schema + number-reserve 服务 + builtin 工具（agents 服务 work-queue 模块）。
- **前端**：无。
- **数据库**：新增 `number_counters` 集合（MongoDB）。
- **API**：新增 MCP 工具 `builtin.work.number.reserve`（经 `/api/v1/mcp` `tools/call`）；可选 REST `POST /api/v1/numbers/reserve`。
- **文档**：`REQUIREMENT.md` / `PLAN.md` / `GIT_WORKFLOW.MD` / `INDEX.md` / 根 `AGENTS.md` + 两个 `_INDEX.md` 头部 + `seagull-bot-rd-worker` skill（seed）。

## 8. 风险与依赖

- **计数器误初始化**：`init` 一旦给错会从错误编号起（如 `init=1` 会撞已占用号）。缓解：首次调用必须显式对齐 `_INDEX.md` 当前 max；已存在计数器忽略 `init`，不会误重置。
- **回退路径仍会撞号**：无工具时文件登记是 best-effort，merge 时需兜底去重（人工 review 或后续加 `_INDEX.md` 撞号校验脚本）。
- **projectId 存在性**：本版只做非空校验，不跨服务校验 projectId 是否存在（后续可接 projects 端点校验）。
- **计数器与 `_INDEX.md` 可能短暂不一致**：工具先分配、`_INDEX.md` 后登记并 commit；若分配后未登记，`_INDEX.md` 会滞后。缓解：拿到编号后立即登记并 commit（规则里强调）。

## 9. 备注

- 编号工具只服务 **docs 的 plan/requirement 编号**（`PLAN-<NNNN>` / `REQ-<NNNN>`），与工作队列 DB 条目的 `id`（`randomUUID`）是两套 ID，本 plan 不做打通。
- seagull 项目首次引导：`number.reserve({ projectId: '<seagull projectId>', kind: 'plan', init: 293 })` / `kind:'requirement', init: 221`。
- 本项目自身（PLAN-0294 / REQ-0222 / REQ-0223）按**现有文件登记**规则完成（工具尚未实现）。
