# Development: REQ-0009_AGENT_HANDOVER（岗位交接）

> 关联 Plan：`docs/plan/SEAGULL_CP_M5_HANDOVER_PLAN.md` · Requirement：`docs/requirement/REQ-0009_AGENT_HANDOVER.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0009_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地岗位交接本体（D-006 / D-026），兑现「换岗继承」核心价值：

- `agents` 增 `lifecycleStatus`（`active|superseded|archived`，默认 `active`，与 `isActive` 兼容）。
- 新增 `agent_handovers` 集合：`fromAgentId`/`toAgentId`/`reason`/`triggeredBy`/`inherited{memoryRefs,evaluations,skills}`/`status`。
- `AgentHandoverService`：发起 → 校验（from/to 存在、to 非归档、from 有可继承引用）→ 继承（记忆引用 + 评价元数据，**不搬 Mem0 内容**）→ 冻结（from 记忆 `active→superseded` 只读）→ 归档（from `superseded` + `isActive=false`）→ 生成交接记录。
- 召回继承合并：继承 agent 的记忆检索 = 「自己引用 + 继承引用」（`memory-router`）。
- 交接 API `POST /agents/:fromId/handover` + `GET /agents/:id/handovers`；前端 agent 详情页「交接」Tab。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 继承机制 | **建立继承关系 + 召回合并**（`AGENT_HANDOVER.MD` §3「查询时合并自己引用 + 继承引用」），不搬 Mem0 数据、可逆 |
| 归档态建模 | 新增 `lifecycleStatus` 字段显式表达（`superseded`/`archived`），`isActive` 保留兼容；归档时同步置 `isActive=false` |
| 在跑任务（A3） | 交接只冻结「记忆 + 新任务」，在跑任务**不自动强转**；显式转移复用 M4 work-queue `handoff`（本需求不自动调用） |
| 继承范围 | 继承 `memoryRefs`（Mem0 引用 ID）+ `evaluations`（记忆元数据 ID 作为评价基线）+ `skills`（仅记录，不自动绑定新 agent） |
| 失效引用（S2） | 召回继承合并时，失效引用在 provider 层容错（单条失败不毁整包） |

## 3. 实现改动

- `schemas/agent.schema.ts`：`AGENT_LIFECYCLE_STATUSES` + `lifecycleStatus` 字段（索引）。
- `schemas/agent-handover.schema.ts`（新增）：`agent_handovers` 集合 + 索引（`fromAgentId`/`toAgentId`/`toAgentId+status`）。
- `modules/agents/agent-handover.service.ts`（新增）：`handover()` + `listForAgent()` + `resolveInheritedSourceAgentIds()`；复用 `buildAgentLookupQuery`（`_id`/`id` 双查）。
- `modules/agents/agent.controller.ts`：`POST :fromId/handover`、`GET :id/handovers`。
- `modules/agents/agent.module.ts`：注册 `AgentMemory` + `AgentHandover` schema + `AgentHandoverService`。
- `modules/memory/memory-router.service.ts`：`recall` 拆分 `recallFrom`（单次召回 + 降级）+ `recallInherited`（继承来源 self scope 召回）+ `mergeHits`（按 `memoryRefId` 去重）+ `resolveInheritedSourceAgentIds`。
- `modules/memory/memory.module.ts`：注册 `AgentHandover` schema（供 router 解析继承来源）。
- 前端：`components/agent-detail/HandoverTab.tsx`（新增）、`pages/AgentDetail.tsx`（交接 Tab + 归档态标记）、`services/agentService.ts`（`handoverAgent`/`listAgentHandovers` + `AgentHandover` 类型）、`types/index.ts`（`lifecycleStatus`）。

## 4. 验证结果

- `agent-handover.service.spec.ts` 6 用例通过：交接成功（继承/冻结/归档/记录）、拒绝自交接、from 缺失、to 非活跃、无可继承记忆、继承源解析（去重 + 只取 completed）。
- `memory-router.service.spec.ts` 增「M5 继承合并」用例通过：继承来源召回合并顺序、去重。
- `build:agents` + 前端 `tsc && vite build` 编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- 交接「在跑任务显式转移」未自动触发，仅提供 work-queue `handoff` 能力复用；是否在交接 UI 内联「转移在跑任务」交互留后续。
- `skills` 继承目前只记录在 `AgentHandover.inherited.skills`，未实际绑定到新 agent（新角色自有 skill，符合设计，但可后续补充）。
- 运行时冒烟未做：编译 + 单测通过，未对活体 MongoDB 做 `nest start` 端到端交接验证。
- 归档 agent 的「新记忆写入拦截」依赖 `memory-write` 调用方感知 `lifecycleStatus`，当前未在写入侧加显式拦截（交接后 `isActive=false` 已挡住活跃列表/领取路径，但直写路径未硬拦）。
