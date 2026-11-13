# Requirement: AGENT_MG_REQ-005_AGENT_HANDOVER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_MG_REQ-005 |
| 所属 Feature | [AGENT_MG](../feature/AGENT_MG.md)（岗位交接 + 归档态）· 关联 [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（召回继承合并） |
| 所属 Plan | [SEAGULL_CP_M5_HANDOVER_PLAN](../plan/SEAGULL_CP_M5_HANDOVER_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

产品已定案（D-006 / D-026）：agent 的 **模型或角色改变 = 岗位交接**，由**新 agent 继承原 agent 的记忆/经验**；prompt/skill 升级不交接。交接的本质是「身份资产转移」——记忆/经验是 agent 的身份资产。M1 已把记忆拆成「Mem0 内容真相源 + Mongo 编排元数据（引用 ID + 评价 + provenance + 审核态）」并回填 `memoryRefId`，使「继承引用、不搬数据」成为可能。本需求落地交接流程本体 + `AgentHandover` 记录 + agent 归档态 + 召回继承合并。

### 2.2 目标

1. **交接流程**（人触发）：人在 UI 发起（选 `fromAgentId`、`toAgentId`、`reason`）→ 校验 → 继承（记忆引用 + 评价元数据归属转移，不搬 Mem0 内容）→ 归档（原 agent `superseded`、记忆冻结只读）→ 生成 `AgentHandover` 记录。
2. **继承范围**（D-026）：继承「记忆引用 + 评价元数据」（+ skill 绑定可选）；**不继承** prompt、模型/渠道配置、身份内核。
3. **归档态**：`Agent` 增加 `lifecycleStatus`（`active|superseded|archived`），归档 agent 不再接收新任务/新记忆写入；兼容 `isActive`。
4. **在跑任务（A3）**：交接只冻结「记忆 + 新任务」，在跑任务继续由原 agent 完成，或由人在 UI 显式转移（复用 M4 work-queue `handoff`）；**不系统自动强转**。
5. **召回继承合并**：继承 agent 的记忆检索 = 「自己引用 + 继承引用」；失效引用（Mem0 引用 ID 失效）跳过 + 告警（S2），不整体失败。

### 2.3 验收条件

- [ ] `agents` 集合支持 `lifecycleStatus`（`active|superseded|archived`），归档 agent 不参与新任务/新记忆写入。
- [ ] 新增 `agent_handovers` 集合（`fromAgentId`/`toAgentId`/`reason`/`triggeredBy`/`inherited{memoryRefs,evaluations,skills}`/`status`/`createdAt`/`completedAt`）。
- [ ] `POST /agents/:fromId/handover`：校验 from/to 存在、to 非归档、from 有可继承引用；继承记忆引用 + 评价元数据；原 agent 记忆 `active→superseded`；原 agent 标 `superseded`；生成交接记录。
- [ ] `GET /agents/:id/handovers`：返回该 agent 作为 from 或 to 的交接历史。
- [ ] 继承召回合并：继承 agent 的 recall 包含「自己引用 + 继承引用」；失效引用被跳过并告警，不整体失败（S2）。
- [ ] 在跑任务不自动强转：交接后原 agent 的在跑任务继续；显式转移走 work-queue `handoff`（A3）。
- [ ] 前端：agent 详情页「岗位交接」入口（选目标 agent + 原因 + 确认）+ 交接历史展示 + superseded/archived 状态标记。
- [ ] 相关测试通过；`AGENT_MG` 追溯表登记；roadmap §5 M5 状态更新。

## 3. 技术方案摘要

- **schema**：`schemas/agent.schema.ts` 增 `lifecycleStatus`（默认 `active`，与 `isActive` 兼容）；新增 `schemas/agent-handover.schema.ts`（`collection: 'agent_handovers'`）。
- **service**：`modules/agents/agent-handover.service.ts`（发起/校验/继承/冻结/归档/生成记录；在跑任务不抢，显式转移复用 `WorkQueueService.handoff`）。
- **召回合并**：`modules/memory/memory-router.service.ts` 对继承 agent 合并「自己引用 + 继承引用」，失效引用校验 + 告警（复用 `memory_degraded` 式告警，S2）。
- **controller**：`modules/agents/agent.controller.ts` 增 `POST /agents/:fromId/handover`、`GET /agents/:id/handovers`。
- **继承关系建模**：Mongo 记录继承关系（`AgentHandover.inherited.memoryRefs` + 交接完成时把原 agent 记忆元数据 `agentId` 重指向或标记继承来源），召回时合并；不搬 Mem0 数据（对齐 `AGENT_HANDOVER.MD` §3）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/schemas/agent.schema.ts`、新增 `schemas/agent-handover.schema.ts`、`modules/agents/agent-handover.service.ts`、`modules/memory/memory-router.service.ts`、`modules/agents/agent.controller.ts`。
- **前端**：`app/frontend/src/components/agent-detail` + `services/agentService.ts`。
- **数据库**：`agents` 加字段；新增 `agent_handovers` 集合（索引：`fromAgentId`/`toAgentId`/`status`）。
- **API**：`POST /agents/:fromId/handover`、`GET /agents/:id/handovers`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_MG_REQ-005_DEVELOPMENT.md) | 待落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：D-006（模型/角色变更触发交接）/ D-026（继承记忆引用 + 人触发 + 原 agent 归档）/ A3（在跑任务冻结语义）/ S2（交接引用失效校验）。
- **边界**：人才市场记忆随行打包（B6）属 `AGENT_MEMO_REQ-003`，本需求只落交接本体 + 召回合并。
- **依赖**：M1（`memoryRefId` 已回填 + 编排层元数据）✅；M4（work-queue `handoff`）✅。
