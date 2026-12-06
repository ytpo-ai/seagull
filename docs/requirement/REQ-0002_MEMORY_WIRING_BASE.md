# Requirement: REQ-0002_MEMORY_WIRING_BASE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-001 |
| 所属 Feature | [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆）· [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（上下文注入） |
| 所属 Plan | [SEAGULL_CP_M0_MEMORY_WIRING_PLAN](../plan/SEAGULL_CP_M0_MEMORY_WIRING_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

产品重定位为 Agent 控制平面，「身份固定」是首要核心价值。但技术诊断发现：记忆数据已在库中持续沉淀（identity / topic / history / todo 等 memo），却因「记忆到 prompt 的最后一公里断裂」从未真正生效——`identityMemos` 每轮查库却无 builder 消费（G0-①）、`memoSnapshot` 只写不读（G0-②）、检索用整段文本当正则导致召回≈0（G1）。本需求按 roadmap M0 兑现「身份固定」，并打下编排层护栏数据模型基础。

### 2.2 目标

1. 接通「紧凑身份内核」注入：渲染去重后的身份内核（我是谁 / 职责 / 能力域 / 工作风格，≤400 tok，带 `kernelVersion`），让身份数据第一次真正进 prompt，且不与 systemPrompt/toolset 重复。
2. 修复检索召回：`getTaskMemoryContext` 改为关键词数组分路检索，使 `topic/history/custom` 记忆可被命中。
3. 消除 `memoSnapshot` 只写不读的冗余 IO。
4. 落地 `agent_memories` 编排元数据 schema + `MemoryProvider` SPI 接口（收口 CRITICAL #4 护栏数据模型基础）。

### 2.3 验收条件

- [ ] 身份内核以固定前缀格式出现在 `assembledContext.messages`，包含 `kernelVersion`，且不含技能矩阵表/工具 ID 列表（避免与 toolset 重复）。
- [ ] `kernelVersion` 不变时命中 fingerprint 缓存（不重复注入）；变化时增量重建，不破坏 prefix cache。
- [ ] V1 用例：写入事实 memo 后用**同义不同词**检索，命中 ≥ 1（修复前必失败）。
- [ ] `getTaskMemoryContext` 的 query 不再以「整段任务文本」作为单个正则/单个子串匹配。
- [ ] `memoSnapshot` 不再每 60s 写入 todo/topic 内容（`refreshedAt` 节流标记保留）。
- [ ] `agent_memories` schema 仅含元数据字段（引用 ID + scope + 评价 + provenance + 审核态 `candidate/active`），不含内容字段；索引齐备。
- [ ] `MemoryProvider` 接口含契约约束（`recall` 返回 `scoreDetail`、`capabilities` 启动期 fail-fast、`write` 幂等 `attemptId`），并有对应单测。
- [ ] 相关单测通过；`AGENT_MEMO.md` / `AGENT_RUNTIME.md` 追溯表已登记。

## 3. 技术方案摘要

详见 [`AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD`](../technical/AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD) §11.0（PR-0 接通 G0 + 修 G1）与 §3.3/§3.4（Memory SPI + 数据模型，真相源方向已按 D-031 修订为「外部内容 + Mongo 编排元数据」）。关键实现点：

- **身份内核渲染**：在 `identity-context.builder.ts` 消费 `input.identityMemos`，渲染紧凑内核（`kernelVersion` 取 identity memo 的 `version`），替换此前「整段暂停注入」。
- **检索修复**：`memo.service.ts#getTaskMemoryContext` / `searchMemosFromCache` 改关键词分路（`$in` 精确 + 短词 `$regex` 兜底），复用 `extractKeywords`。
- **memoSnapshot 收口**：`runtime-orchestrator.service.ts#refreshSessionMemoSnapshot` 停用 todo/topic 内容写入。
- **元数据 schema**：新增 `agent-memory.schema.ts`（集合 `agent_memories`，只存元数据）。
- **SPI 接口**：新增 `memory/contracts/memory-provider.interface.ts`（只落接口 + 类型，不实现 provider）。

### 影响范围

- **后端**：`identity-context.builder.ts`、`memory-context.builder.ts`、`memo.service.ts`、`runtime-orchestrator.service.ts`；新增 `agent-memory.schema.ts`、`memory/contracts/`。
- **前端**：无。
- **数据库**：新增 `agent_memories` 集合（编排元数据，不存内容）。
- **API**：无新增对外端点。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0002_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **风险**：身份内核与 systemPrompt/toolset 重复 → 渲染时显式剔除技能矩阵表与工具 ID 列表；注入破坏 prefix cache → 固定前缀 + `kernelVersion` 增量重建；`agent_memories` 与 `agent_memos` 命名混淆 → 文档显式区分。
- **边界**：身份内核的「决策偏好 / 边界 / 当前承诺」字段当前身份 memo 尚未产出，M0 只渲染已存在字段，其余为后续演进项。
- **依赖**：无前置依赖；本需求为 M1（外部 Mem0 接入）提供 `agent_memories` 元数据 schema + Memory SPI 接口基础。
