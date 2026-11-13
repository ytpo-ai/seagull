# Plan: SEAGULL_CP_M5_HANDOVER（M5 · 岗位交接 + 人才市场预留）

> 本文件是 [`SEAGULL_CONTROL_PLANE_PLAN`](./SEAGULL_CONTROL_PLANE_PLAN.md) 顶层 roadmap 的 **M5 里程碑 sub-plan**。
> M5 兑现「换岗继承」+ 为「Agent 人才市场（可打包/可分发）」预留架构余地，交付两块：
> - **岗位交接**：换岗继承（记忆引用 + 评价元数据，不搬内容）+ `AgentHandover` 记录 + 原 agent 归档态 + 记忆/新任务冻结 + 在跑任务继续或显式转移。
> - **人才市场预留（B6）**：记忆随行打包完整实现 = Mongo 元数据 + Mem0 内容快照 → 自包含包。
>
> 上游决策依据：`docs/product/DECISIONS.md` D-006（模型/角色变更触发交接）/ D-026（继承记忆引用 + 人触发 + 原 agent 归档）/ D-012（Mongo 管理面只存引用）；技术设计沿用 [`AGENT_HANDOVER.MD`](../technical/AGENT_HANDOVER.MD)（交接流程/数据模型/继承机制）。收口约束：`CEO_REVIEW.md` A3（在跑任务冻结语义）/ B6（记忆随行导出）/ S2（交接引用失效校验）。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | 跨模块：[AGENT_MG](../feature/AGENT_MG.md)（岗位交接 + 归档态）· [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆随行打包）· [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（召回继承合并） |
| 上游 roadmap | [SEAGULL_CONTROL_PLANE_PLAN](./SEAGULL_CONTROL_PLANE_PLAN.md) §4 M5 |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

M4 已交付「工作队列（义务传递）+ 评价/Skill 闭环 + 外部 agent 领取/拉起」。本 plan 是 roadmap 的收官里程碑，落地两件此前只做了「预留」的事：

1. **岗位交接**：产品已定案（D-006/D-026）「模型/角色改变 = 换岗，需新 agent 继承原 agent 的记忆/经验；prompt/skill 升级不交接」。M1 已把记忆拆成「Mem0 内容真相源 + Mongo 编排元数据（引用 ID + 评价 + provenance + 审核态）」并回填了 `memoryRefId`，使「继承引用、不搬数据」成为可能。本 plan 补上交接流程本体、`AgentHandover` 记录、agent 归档态、记忆/新任务冻结，以及召回时的「自己引用 + 继承引用」合并。
2. **人才市场预留（B6）**：M1 只落 `MemoryExportService` 骨架（元数据 + 引用 ID，`contentSnapshot` 标注「M5 完整实现」）。本 plan 把 Mem0 内容快照补齐，产出「Mongo 元数据 + Mem0 内容快照」自包含包，为「agent 可打包/可分发」留桥（`POSITIONING.md` §2 远期愿景）。

核心原则：**交接不搬数据**（内容留在 Mem0，只换归属/继承引用）；**交接不自动强转在跑任务**（A3：冻结记忆/新任务，在跑任务继续或人显式转移）。

## 3. 目标

1. **交接流程**：人在 UI 发起（选 fromAgentId、toAgentId、reason）→ 校验 → 继承（记忆引用 + 评价元数据归属转移，不搬 Mem0 内容）→ 归档（原 agent `superseded`、记忆冻结只读）→ 生成 `AgentHandover` 记录。
2. **agent 生命周期归档态**：`Agent` 增加 `lifecycleStatus`（`active|superseded|archived`，默认 `active`，兼容 `isActive`）；归档 agent 不再接收新任务/新记忆写入。
3. **在跑任务语义（A3）**：交接只冻结「记忆 + 新任务」；在跑任务继续由原 agent 完成，或由人在 UI 显式转移（复用 M4 work-queue `handoff`）。
4. **召回继承合并**：继承 agent 的记忆检索 = 「自己引用 + 继承引用」合并；**失效引用校验（S2）**——Mem0 引用 ID 失效时跳过该引用 + 告警，不整体失败。
5. **记忆随行打包（B6）**：`MemoryExportService` 完整实现，拉取 Mem0 内容快照（按 `memoryRefId`），与 Mongo 元数据合并打包为自包含包；单条拉取失败标记 `snapshotErrors`，不毁整包。

## 4. 执行步骤

1. **数据模型 + schema**：`agent.schema.ts` 增 `lifecycleStatus`（`active|superseded|archived`，默认 `active`）；新增 `agent-handover.schema.ts`（`fromAgentId`/`toAgentId`/`reason`/`triggeredBy`/`inherited{memoryRefs,evaluations,skills}`/`status`/`createdAt`/`completedAt` + 索引）。

2. **交接领域服务 `AgentHandoverService`**：发起校验（from/to 存在、to 非归档、from 有可继承引用）→ 继承（Mongo 建立继承关系，不搬 Mem0 数据）→ 冻结（原 agent 记忆 `active→superseded` 只读 + 原 agent 标 `superseded`）→ 生成 `AgentHandover` 记录；**在跑任务不自动强转**，可选调 work-queue `handoff` 显式转移（A3）。含单测。

3. **记忆召回继承合并**：`memory-router` 对继承 agent 合并「自己引用 + 继承引用」召回；失效引用校验（S2）——跳过失效引用 + 告警。

4. **交接 API**：`POST /agents/:fromId/handover`（body `{ toAgentId, reason }`，`reason` 枚举 `model-change|role-change`）+ `GET /agents/:id/handovers`（交接历史）。契约测试。

5. **记忆随行打包 B6 完整实现**：`Mem0Provider` 增「按 memoryRefId 拉内容快照」能力（`GET /memories/{id}`，容错：单条失败标记而非整体失败）；`MemoryExportService.export()` 产出「Mongo 元数据 + Mem0 内容快照」自包含包。单测 + 敌意 QA（引用失效、部分拉取失败）。

6. **前端交接 UI**：agent 详情页「岗位交接」入口（选目标 agent + 原因 + 确认），交接历史展示，superseded/archived 状态标记。复用 `app/frontend/src/components/agent-detail`。

7. **测试 + 文档**：交接竞态、继承召回合并、失效引用救援、B6 部分失败容错、敌意 QA；更新 `AGENT_MG` / `AGENT_MEMO` / `AGENT_RUNTIME` 追溯表 + 回链 roadmap §5。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：M5 的「岗位交接」与「记忆随行打包 B6」是两个**独立模块、各自可独立验收**的子交付物（交接可独立验收「发起→继承→归档→召回合并」；B6 可独立验收「导出自包含包」），故 **1 plan → 2 requirement**（与 roadmap §5「预计 requirement: 1–2」一致，取 2）。

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| AGENT_MG_REQ-005 | 岗位交接（交接流程 + AgentHandover + 归档态 + 召回继承合并 + 交接 UI） | [AGENT_MG_REQ-005_AGENT_HANDOVER](../requirement/AGENT_MG_REQ-005_AGENT_HANDOVER.md) | in-progress |
| AGENT_MEMO_REQ-003 | 记忆随行打包 B6 完整实现（Mem0 内容快照 + 自包含包） | [AGENT_MEMO_REQ-003_MEMORY_EXPORT_PACKAGE](../requirement/AGENT_MEMO_REQ-003_MEMORY_EXPORT_PACKAGE.md) | in-progress |

## 6. 关键影响点

- **后端**（`app/backend/apps/agents/src/`）：`schemas/agent.schema.ts`（`lifecycleStatus`）+ 新增 `schemas/agent-handover.schema.ts` + `modules/agents/agent-handover.service.ts`；扩展 `modules/memory/`（`memory-router` 继承合并 + `memory-export.service` 完整化 + `mem0.provider` 取内容）。
- **数据库**：`agents` 加字段；新增 `agent_handovers` 集合 + 索引。
- **API**：`POST /agents/:fromId/handover`、`GET /agents/:id/handovers`、记忆导出端点。
- **前端**（`app/frontend/src/`）：agent 详情页交接入口/历史/归档态（`components/agent-detail` + `services/agentService.ts`）。
- **测试**：交接竞态、继承召回合并、失效引用救援（S2）、B6 部分失败容错、敌意 QA。
- **文档**：`AGENT_MG` / `AGENT_MEMO` / `AGENT_RUNTIME` 追溯表 + roadmap §5。

## 7. 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| Mem0 无「按 id 取内容」稳定端点 / 快照拉取失败 | B6 导出内容缺失 | 容错：单条失败标记 `snapshotErrors`，不毁整包；开发期先确认 v2.2.1 `GET /memories/{id}` 契约 |
| 继承引用在 Mem0 失效（S2 失败模式） | 交接后检索不到记忆 | 召回时校验引用 + 跳过失效引用 + 告警（不整体失败） |
| 交接与在跑任务竞态 | 强转制造脏状态 | 只冻结记忆/新任务，在跑任务不抢；显式转移走 work-queue `handoff`（A3） |
| 继承后 scope 隔离 | B 越权读 A 之外记忆 | 继承合并限定在「该 agent 自己的 self scope + 继承链」，不跨团队/org 越权 |
| 归档 agent 被外部 connector 继续写 | 归档后仍产生新记忆 | 归档即冻结新写入（写入侧拦截）+ 在跑任务继续但新写入拒绝 |
| 依赖 | — | 依赖 M1（`MemoryExportService` 骨架 + `memoryRefId` 已回填）✅；依赖 M4（work-queue `handoff`）✅ |

## 8. 备注

- 本 sub-plan 不承载实现级细节（`AgentHandover` 字段终态、继承关系建模方式、Mem0 取内容端点契约），下沉到 requirement + development。
- **继承机制**：采用「Mongo 建立继承关系 + 召回合并」（`AGENT_HANDOVER.MD` §3「查询时合并自己引用 + 继承引用」），不搬 Mem0 数据、可逆。
- **归档态**：新增 `lifecycleStatus` 字段显式表达，`isActive` 保留兼容（`lifecycleStatus=superseded/archived` 时等效 `isActive=false`）。
- 与 roadmap §4 依赖关系一致：M5 依赖 M1、M4。
