# Development: REQ-0002_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-001 记忆接线 + 编排层基座](../requirement/REQ-0002_MEMORY_WIRING_BASE.md) |
| 所属 Feature | [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆）· [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（上下文注入） |
| 所属 Plan | [SEAGULL_CP_M0_MEMORY_WIRING_PLAN](../plan/SEAGULL_CP_M0_MEMORY_WIRING_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-11-14 |
| 状态 | 已完成 |

## 2. 实现摘要

兑现「身份固定」核心价值：让已有身份数据第一次真正进 prompt，同时打下编排层护栏数据模型基础。核心是接通 G0（身份内核注入）+ 修 G1（检索召回）+ 收口 G0-②（memoSnapshot 冗余 IO），并落地 `agent_memories` 编排元数据 schema（D-031）+ Memory SPI 接口（收口 CRITICAL #4 护栏）。

关键设计决策：身份 memo 全文（Agent Profile/技能矩阵/能力域/工作风格）与 systemPrompt/toolset 高度重复，因此**不原样注入全文**，而是渲染去重后的「紧凑身份内核」（我是谁/角色/能力域/工作风格，≤400 tok，带 `kernelVersion`），显式剔除技能矩阵表与工具 ID 列表。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/agents/context/identity-kernel.renderer.ts`（新增） | 纯函数渲染器：从 identity memo markdown 提取「名称/角色/描述/主要领域/模型能力/工作风格」，剔除技能矩阵/工具集/系统提示词摘要/元信息，产出 `{ content, version }` |
| `apps/agents/src/modules/agents/context/identity-context.builder.ts` | 消费 `input.identityMemos`，渲染紧凑内核并以独立 `blockType='identity-kernel'` 走 fingerprint 增量注入（`kernelVersion` 不变则复用缓存） |
| `apps/agents/src/modules/agents/context/context-block-builder.interface.ts` | `identityMemos` 类型扩展 `id?`/`version?` 字段 |
| `apps/agents/src/modules/memos/memo.service.ts` | `getTaskMemoryContext` 由整段文本单正则改为关键词数组分路检索；新增 `searchMemosByKeywords`/`extractQueryKeywords`/`extractCjkBigrams`；`searchMemosFromCache` 改多关键词命中 |
| `apps/agents/src/modules/runtime/runtime-orchestrator.service.ts` | `refreshSessionMemoSnapshot` 停用 identity/todo/topic 内容抓取与写入，仅维护 `refreshedAt` 节流标记；移除不再使用的 `memoService` 依赖 |
| `apps/agents/src/modules/memory/contracts/memory-provider.interface.ts`（新增） | MemoryProvider SPI 契约接口 + 类型 + `MEMORY_CAPABILITIES/STATUSES/SCOPE_TYPES` 常量，含 recall scoreDetail / capabilities fail-fast / write attemptId 幂等约束 |

### 前端

无（M0 为后端 + 数据模型）。

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 新增集合 `agent_memories`（`apps/agents/src/schemas/agent-memory.schema.ts`） | 编排元数据：`id/agentId/memoryRefId/scopeType/scopeId/tier/kind/evaluation/provenance/status/dedupKey`；**不存内容**（D-031）；索引含 agent+scope+tier+status、`dedupKey` 唯一 partial active（幂等） |

## 4. 验证结果

- [x] 单元测试通过（26 项：kernel 渲染/注入、G1 关键词命中、schema 字段/索引、SPI 契约）
- [x] Lint / TypeCheck 通过（ESLint 无告警；`nest build agents` 编译通过）
- [x] 功能验证通过（身份内核出现在 `assembledContext.messages`；多行 query 中单行关键词可命中 memo）
- 验证说明：`context-assembler.service.spec.ts` 存在一处**预先存在的失败**（stale spec：传 6 个 builder 而服务现为 7 个），与本次改动无关，未触碰。

## 5. 踩坑记录

- **中文检索无分词器**：`extractKeywords` 对纯中文句子会得到整句（无空格分词），`$in` 命中率低。M0 采用「按行拆分 + 中文 2-gram」兜底（`extractCjkBigrams`），对 `title/content` 做短词 `$regex` 子串召回；真正的语义召回（同义不同词）留 M1 Mem0 向量。
- **身份内核注入位置**：身份内核是稳定前缀，应走独立 fingerprint `blockType`（`identity-kernel`），避免与 identity-base 共用指纹导致 `kernelVersion` 变化时整块失效。
- **memoSnapshot 移除依赖**：`refreshSessionMemoSnapshot` 停用内容写入后，`memoService` 在 `RuntimeOrchestratorService` 中成为未使用依赖，需一并从构造器移除，避免 ESLint/死代码。

## 6. 关联 Fix

无（本次开发未产生修复记录）。
