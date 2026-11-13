# Plan: SEAGULL_CP_M0_MEMORY_WIRING（M0 · 记忆接线 + 编排层基座）

> 本文件是 [`SEAGULL_CONTROL_PLANE_PLAN`](./SEAGULL_CONTROL_PLANE_PLAN.md) 顶层 roadmap 的 **M0 里程碑 sub-plan**。
> M0 是「首个可开工」里程碑（1–2 人日、零新增基础设施、价值最大）：让**已有身份数据第一次真正进 prompt**，兑现「身份固定」核心价值，同时打下**编排层护栏数据模型**基础（收口 CRITICAL #4）。
>
> 上游决策依据：`docs/product/DECISIONS.md` D-031（外部 Mem0 为记忆内容真相源 + Mongo 为编排元数据真相源）、`docs/product/CEO_REVIEW.md` B1（身份内核 Seagull 侧持久化）；技术设计沿用 [`AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD`](../technical/AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD) §12 的 PR-0（接通 G0 + 修 G1），其「真相源」方向已按 D-031 修订。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | 跨模块：[AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆）· [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（上下文注入） |
| 上游 roadmap | [SEAGULL_CONTROL_PLANE_PLAN](./SEAGULL_CONTROL_PLANE_PLAN.md) §4 M0 |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

产品已重定位为 **Agent 控制平面**，「身份固定」是其首要核心价值。但技术侧诊断（`AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD` §1.2）发现：**记忆到 prompt 的最后一公里是断的**——数据早已在库里持续沉淀，却从未被注入：

| Gap | 已核实的代码事实 | 后果 |
|-----|------------------|------|
| **G0-①** 身份记忆无人消费 | `agent-executor.service.ts:2216` 每轮查 `getIdentityMemos()` 并传入 `ContextBuildInput.identityMemos`（`:2280`，类型定义 `context-block-builder.interface.ts:38`），但 7 个 builder 无一消费；`identity-context.builder.ts:76-79` 留有「Identity memo 注入暂停（与 systemPrompt/toolset 重复，省 token）」注释 | 身份 memo 每轮白查一次（+1 Mongo 往返），身份数据对模型不可见 |
| **G0-②** memoSnapshot 只写不读 | `runtime-orchestrator.service.ts:1227` 每 60s 写 identity/todo/topic 快照（各截 3000 字）到 `AgentSession.memoSnapshot`，`getSessionMemoSnapshot`（`runtime-persistence.service.ts:738`）仅被用于「读 `refreshedAt` 判断节流」，内容从不拼进 prompt | 大量无效 IO/DB 写 |
| **G1** 检索召回≈0 | `memory-context.builder.ts:39` 拼「标题+描述+末条消息」整段；`getTaskMemoryContext`（`memo.service.ts:588`）把它当**单个正则**（`searchMemos` `:313`）、`searchMemosFromCache` 当**整段 `includes`**（`:1400`） | 多行整段文本几乎不可能命中任何 memo，`topic/history/custom` 事实上从未被检索到 |

> **关键设计约束**：身份 memo 内容（Agent Profile / 技能矩阵 / 能力域 / 工作风格，见 `identity-aggregation.service.ts:161-227`）与 systemPrompt / guideline / toolset 高度重复，此前已被刻意「暂停注入」以省 token。因此 M0 的「接通 identityMemos」**不是原样注入全文**，而是渲染一个**去重后的紧凑「身份内核」**。

## 3. 目标

1. **接通身份内核注入（G0-①）**：渲染紧凑「身份内核」固定前缀块（我是谁 / 职责 / 能力域 / 工作风格，≤400 tok，带 `kernelVersion`），让身份数据第一次真正进 prompt，且不与现有 systemPrompt/toolset 重复。
2. **修复检索召回（G1）**：`getTaskMemoryContext` 从「整段文本单正则」升级为「关键词数组分路召回」，让 `topic/history/custom` 记忆真正可被命中。
3. **处理 memoSnapshot（G0-②）**：消除只写不读的冗余快照 IO。
4. **打下编排层护栏数据模型基础（收口 CRITICAL #4）**：新增 `agent_memories` 编排元数据 schema + `MemoryProvider` SPI 接口（provider-agnostic），承载 D-031 的「审核态 / provenance / 引用 ID」护栏，为 M1 外部 Mem0 接入与 M2 记忆注入预留接口。

## 4. 执行步骤

1. [ ] **接通「紧凑身份内核」注入（G0-①）**：在 identity 层（`identity-context.builder.ts`）重新消费 `input.identityMemos`，渲染紧凑内核（提取「我是谁/角色/职责/能力域/工作风格」，去重 systemPrompt/toolset/技能矩阵，≤400 tok，固定前缀格式 + `kernelVersion` 取自 identity memo 的 `version`），替代此前的「整段暂停」；`kernelVersion` 变化时通过 fingerprint 增量重建该块，其余场景复用缓存，避免破坏 prefix cache。身份内核的稳定前缀格式保持 cache-friendly（见 §7 风险 2）。

2. [ ] **修复检索召回（G1）**：`getTaskMemoryContext` 的 query 从「整段任务文本」改为「关键词数组分路检索」——复用/升级现有私有 `extractKeywords`（`memo.service.ts:1304`）对「任务标题 / 末条用户消息 / 已抽取关键词」分别分词，`tags`/`contextKeywords` 走 `$in` 精确匹配（高准确）+ `title`/`content` 走短词 `$regex` 兜底（仅当关键词 < 3 个），合并去重按 `updatedAt` 排序；`searchMemosFromCache` 同步改为「关键词命中」而非整段 `includes`。

3. [ ] **处理 memoSnapshot（G0-②）**：停用 `memoSnapshot` 中 todo/topic 的冗余快照内容写入（保留 `refreshedAt` 节流标记不误伤 60s 节流逻辑），identity 部分不再依赖 snapshot——身份内核渲染直接读 `identityMemos`（Seagull Mongo 已是 B1 的持久化真相源，内核为确定性渲染）。

4. [ ] **`agent_memories` 编排元数据 schema（收口 CRITICAL #4）**：新增 `agent-memory.schema.ts`（集合 `agent_memories`），按 D-031 **只存元数据不存内容**：`id` / `agentId` / `memoryRefId`（外部 Mem0 引用 ID，M0 先可空，M1 填充）/ `scopeType+scopeId`（self·team·org）/ `tier`（core·episodic·semantic）/ `kind` / `evaluation`（importance·outcomeScore·accessCount）/ `provenance`（source·refId·runId·provider）/ `status`（candidate·active·superseded·archived，审核态护栏）/ `dedupKey`（幂等）+ 索引（agent+scope+tier+status、`dedupKey` 唯一 partial active）。

5. [ ] **Memory SPI 接口（provider-agnostic）**：新增 `memory/contracts/memory-provider.interface.ts`，定义 `MemoryProvider`（`id` / `capabilities` / `health` / `recall` / `write?` / `forget?` / `rebuild?`）+ `MemoryScope` / `MemoryRecord`（元数据视角）/ `MemoryRecallRequest` / `MemoryHit` 类型与契约注释（`recall` 必须返回可解释 `scoreDetail`；`capabilities` 启动期校验 fail-fast；`write` 接受 `attemptId` 幂等）。**M0 只落接口 + 类型 + 契约单测，不实现 provider/router**（provider 实现留给 M1 的 Mem0 adapter、M2 的 native 实现）。

6. [ ] **测试 + 文档**：新增 spec——① 身份内核必现于 `assembledContext.messages` 且含 `kernelVersion`；② V1「同义不同词检索命中 ≥1」断言（当前必失败，证明 G1 修复）；③ `agent_memories` schema 元数据字段/索引/幂等单测；④ Memory SPI 契约约束单测（fail-fast / 幂等 / scoreDetail）。同步更新 `AGENT_MEMO.md`、`AGENT_RUNTIME.md` 需求追溯表。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：M0 的「记忆接线 + 编排层基座」是一条环环相扣的链路（身份内核注入 + 检索修复 + 元数据 schema + SPI 接口），无法拆成可独立验收的多个子交付物，故 **1 plan → 1 requirement**（与 roadmap §5「预计 requirement: 1」一致）。

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-001 | 记忆接线 + 编排层基座 | [AGENT_MEMO_REQ-001_MEMORY_WIRING_BASE](../requirement/AGENT_MEMO_REQ-001_MEMORY_WIRING_BASE.md) | draft |

## 6. 关键影响点

- **后端**（`apps/agents`）：`identity-context.builder.ts`（身份内核渲染）、`memory-context.builder.ts`/`memo.service.ts`（G1 检索）、`runtime-orchestrator.service.ts`（memoSnapshot 收口）、新增 `agent-memory.schema.ts` + `memory/contracts/` SPI 接口。
- **数据库**：新增 `agent_memories` 集合（编排元数据，不存内容）。
- **前端**：无。
- **API**：无新增对外端点（`agent_memories` 为内部编排元数据，M1/M2 才对外）。
- **测试**：V1 检索命中断言 + 身份内核注入断言 + schema/SPI 契约单测。
- **文档**：`AGENT_MEMO.md` / `AGENT_RUNTIME.md` 追溯表 + 回链 roadmap。

## 7. 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| 身份内核与 systemPrompt/toolset 重复 | token 浪费（此前「暂停注入」的原因） | 内核渲染只提取「我是谁/职责/能力域/工作风格」，显式剔除技能矩阵表与工具 ID 列表（已由 toolset 层承载） |
| 身份内核注入破坏 prefix cache | 成本上升 | 内核固定前缀格式 + `kernelVersion` 稳定；`kernelVersion` 不变则 fingerprint 复用缓存，变化才增量重建；监控 `cacheReadTokens` 占比 |
| memoSnapshot 收口误伤节流逻辑 | 每 60s 重复写快照 | 仅停用 todo/topic 内容写入，保留 `refreshedAt` 字段与节流判断 |
| `agent_memories` 与既有 `agent_memos`（memo）概念混淆 | 命名漂移 | 新集合命名 `agent_memories`（编排元数据），既有 `agent_memos`（memo 内容）不动；文档中显式区分「编排元数据真相源」vs「memo 内容」 |
| 依赖 | — | 无（M0 零新增基础设施；M1 依赖本 M0 的 `agent_memories` schema + SPI 接口） |

## 8. 备注

- 本 sub-plan 不承载实现级细节（内核渲染函数字段映射、SPI 方法签名最终形态），下沉到 requirement + development。
- 身份内核的「决策偏好 / 边界 / 当前承诺」字段当前身份 memo 尚未产出（见 `identity-aggregation.service.ts`），M0 只渲染**已存在**字段；这些字段是后续 achievement/criticism/evaluation 聚合的演进项，不在 M0 范围。
- 与 roadmap §4 依赖关系一致：M0 无前置依赖，为 M1（外部 Mem0 接入）提供 `agent_memories` 元数据 schema + Memory SPI 接口基础。
