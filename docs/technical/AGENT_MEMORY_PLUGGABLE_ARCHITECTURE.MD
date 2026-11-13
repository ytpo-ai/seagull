# Agent 长期记忆可插拔架构（Memory SPI + 场景路由）技术设计

> 版本：v1（设计稿，未实施）
> 日期：2026-11-13
> 范围：`apps/agents` 记忆写入/检索/注入链路 + `agent.config` 配置体系 + 团队记忆 scope

> ⚠️ **决策修订（2026-11-13，CEO 评审裁决 D-031）**：本文档 §0.1/§0.2-D1「Mongo 为记忆内容唯一真相源、外部仅派生索引」的路线已被产品层否决。**最终方向 = 外部 Mem0 为记忆内容真相源 + Mongo 为编排层元数据真相源**（见 `docs/product/DECISIONS.md` D-012/D-031）。本文档其余部分（Memory SPI 接口、G0/G1 接线、降级/护栏、指标、验收用例 V1–V7）仍有效，但「真相源」方向按 D-031 执行：外部为内容真相源，三条安全护栏（防投毒/审核态/provenance）上移到 Seagull 编排层（Mongo 元数据）强制执行。
> 外部输入：`/Users/van/Workspace/learn` 下 Graphiti / Mem0 / Hy-Memory 2.0 / MemPalace / MemOS 2.0 五份项目分析，以及 openrig 上下文工程分析
> 关联现有文档：`docs/feature/AGENT_MEMO.md`、`docs/technical/AGENT_MEMO_IDENTITY_DESIGN.md`、`docs/technical/AGENT_MEMO_EVALUATION_DESIGN.md`、`docs/technical/SESSION_CONTEXT_ARCHITECTURE.MD`、`docs/technical/AGENT_LIFECYCLE_HOOK_TECHNICAL_DESIGN.md`、`docs/plan/AGENT_CONFIG_JSON_EXTENSION_PLAN.md`

---

## 0. 一页纸决策卡（只看这一段也能拍板）

### 0.1 推荐架构一句话

**不替换现有 Memo，而是在它前面加一层"记忆 SPI + 场景路由"**（⚠️ 真相源方向已按 D-031 修订）：MongoDB 新集合 `agent_memories` 承载**编排层元数据**（引用 ID + scope + 时间戳 + 生命周期 + 审核态 + provenance），Memo 降级为其中 `core` 层的渲染产物；检索从"整段任务文本当正则"升级为"关键词 + 向量两路召回再融合"；记忆**内容**真相源 = 外部 Mem0（D-031），本文档原「Mongo 为内容真相源」的表述已废弃。

**但在此之前有一个更紧急的发现**：现有 Memo 到 prompt 的链路其实是**断的**——`identityMemos` 每轮查库却无人消费，`memoSnapshot` 只写不读，`getTaskMemoryContext` 用整段任务文本做子串匹配（见 §1.2 G0/G1）。**先花 1–2 人日接通这条链路，比任何架构重构的投入产出比都高**，因为数据早已在库里持续沉淀。

### 0.2 三条不可让步的设计决策

| # | 决策 | 理由（来自分析材料） |
|---|---|---|
| **D1** | ~~单一真相源：`agent_memories` 只写 Mongo~~ → 已按 D-031 修订：内容真相源 = 外部 Mem0；Mongo 只承载编排层元数据 + 审核态 + provenance | 五个外部项目全部缺"审核态/审计溯源"（Hy 的 scope 校验了不生效、MemPalace 无多租户、Mem0 删除不等于清除）。双写必然长出 openrig 那样的 `reconcile-session` 补丁群 |
| **D2** | 写入走"1 次 LLM 抽取 + 规则裁决"，不照搬 Graphiti 的 10–30 次 | Graphiti 每条 episode 实测 ~14 次串行调用、$0.005/条（4o-mini）、1 句话可跑 626s。我们的写入频次是"每次 run"，必须走 Mem0 v3 的 1 次调用路线 |
| **D3** | 失效只标不删（`validTo` + `supersededBy`），删除必须走显式 `forget` 并级联派生索引 | Graphiti 的 4 时间戳分离"世界何时为真"与"我何时知道"，但默认 `search()` 不过期边导致 41%（1616/3950）带 `invalid_at` 的边仍被召回；我们不复制这个默认值，默认过滤 |

### 0.3 场景 → 方案速查（完整矩阵见 §6）

| 场景 | 推荐组合 | 主要成本 |
|---|---|---|
| 会议协作 | 原生增强（Core + Episodic[meeting] + Team scope） | 0 新基础设施 |
| 任务规划（Planner） | 原生增强 + 计划决策共享到 Team | 0 新基础设施 |
| 代码/运维执行 | 原生增强 + 向量召回 + Deduction 负反馈 | 1 次 embedding（可忽略） |
| 单聊/问答 | 原生轻量（Core + 关键词） | 最低 |
| Agent 间协作 | Team scope + 短 TTL 结构化记忆 | 0 新基础设施 |
| 知识沉淀/研究 | 原生增强 或 外接 memos（文档型） | 可选 1 个服务 |
| 人事/绩效/高管决策 | 原生增强 + 时间线审计（Graphiti 式时间戳） | 0；若要关系图谱再上 Graphiti |

**结论：P0+P1（约 20 人日）就能覆盖 90% 场景，不需要引入 Neo4j / 向量数据库 / Python 服务。** 外部方案留作按场景插拔的 P3 选项。

---

## 1. 现状诊断：为什么"记不住"

### 1.1 现有链路（代码事实）

```
[Memo 写入]                        [检索]                          [注入]
runtime-orchestrator              memo.service                    context-assembler
 ├ appendRunSummary ──────┐        ├ searchMemos()                 ├ 7 builders 顺序执行
 ├ memoSnapshot 队列      │        │   filter.$or = [regex]        ├ identity  (静态前缀)
 └ task.completed 事件 ───┤        └ searchMemosFromCache()       ├ toolset
                          ▼            haystack.includes(query)   ├ domain
   MemoWriteQueue (Redis)                                             ├ collaboration
     └→ Mongo agent_memos                                             ├ task
     └→ memos/<agentId>/<kind>/*.md                                   ├ deduction
                                                                      └ memory  ← 动态尾部
```

关键代码位置：

| 环节 | 文件 | 事实 |
|---|---|---|
| 检索入口 | `modules/memos/memo.service.ts:588` `getTaskMemoryContext` | `candidateKinds = ['identity','todo','history','topic','custom']`，固定 `limit=4` |
| Mongo 检索 | 同上 `:288-316` | 整个 query 作为**一个** `new RegExp(escaped,'i')` 去 `$or` 匹配 title/content/tags/contextKeywords |
| 缓存检索 | 同上 `:1381-1406` | `haystack.includes(keyword)`，keyword 是整段 query |
| 注入 | `modules/agents/context/memory-context.builder.ts` | 只注入 `runSummaries.slice(-8)` + 最多 4 条 memo 的 **220 字摘要** |
| 装配 | `context-assembler.service.ts` | 7 层 builder 串行，`memory` 在最后（这点是对的，见 §3.7） |
| 去重 | `context-fingerprint.service.ts` | 按 scope 的 hash 去重；`skipDedup = !sessionId` |
| 配置 | `agent.schema.ts:84` | `config?: Record<string, unknown>` 已可读写（`agent.service.ts:485` `normalizeAgentConfig`） |
| **identity 注入** | `agent-executor.service.ts:2216` → `:2280` | `getIdentityMemos()` 每轮查库拿到 identity memo，传进 `ContextBuildInput.identityMemos`——但**7 个 builder 里没有任何一个读这个字段** |
| **memoSnapshot** | `runtime-orchestrator.service.ts:1251` | identity/todo/topic 快照写入 `AgentSession.memoSnapshot`，但全仓库**没有任何读取方**把它拼进 prompt |

### 1.2 七个 Gap（按影响排序）

| # | Gap | 证据 | 后果 |
|---|---|---|---|
| **G0** | **记忆到 prompt 的最后一公里是断的（比"检索弱"更严重）** | ① `agent-executor.service.ts:2216` 每轮查 `getIdentityMemos()` 并传入 `identityMemos`，但 `context/` 下**无任何 builder 消费该字段**（仅 spec 引用）；② `memoSnapshot`（identity/todo/topic 三份快照）只写不读，`getSessionMemoSnapshot` 无调用方；③ `getTaskMemoryContext` 的 query 是整段任务文本 | 除 `runSummaries.slice(-8)` 外，**Memo 系统对模型完全不可见**。这不是"记忆不够先进"，是"数据都在库里，但没接上管子"。identity memo 每轮白查一次库（还多一次 Mongo 往返） |
| **G1** | 检索召回≈0（高置信度静态推断） | `getTaskMemoryContext` 把 `title + "\n" + description + "\n" + 最后一条消息` 拼成一个字符串当 query；`searchMemos` 再把它当**单个正则**、`searchMemosFromCache` 当**单个子串**。多行整段文本几乎不可能命中任何 memo | `topic` / `history` / `custom` 记忆**事实上从未被检索到** |
| **G2** | 写入无抽取、无去重、无冲突消解 | Memo 是整篇 Markdown `version++` 覆盖写；`identity` 聚合每次全量覆盖 `content` | 旧结论被新结论物理覆盖，无法回答"我上个月为什么这么决定"；重复内容无限膨胀 |
| **G3** | 无时间语义 | `agent_memos` 无 `validFrom/validTo`，只有 `updatedAt`；evaluation 按 `period` 覆盖 | 无法区分"当时为真"与"现在为真"；事实变化后旧事实仍可能被当现状 |
| **G4** | 无团队/协作记忆 | 所有 memo 以 `agentId` 为主键；协作信息只活在 `session.collaborationContext`（会话内） | Agent 之间无法共享"上次会议定了什么"、"这个计划里谁负责什么" |
| **G5** | 无使用反馈 | 注入的 4 条记忆不记录 ID，`task.completed` 不回流"这条记忆有没有用" | 无法淘汰错误记忆，也无法提升有效记忆的权重 |
| **G6** | 不可配置 | `MemoryContextBuilder` 硬编码：所有 agent、所有场景都是 `limit=4` + 220 字 + 同样的 prompt | 高管需要决策史、工程师需要代码约定、会议助理需要会议纪要——却拿到同一份喂养 |
| **G7** | 无 token 预算 | 没有 per-run 记忆预算；超长时靠模型自身截断 | 记忆越长越容易被截断在中间，且成本不可控 |

> **G0 的意义**：它把这件事的性质从"要不要引入更先进的记忆系统"改成了"先把已经沉淀的数据接进上下文"。后者 1–2 人日、零新增基础设施、零新增 LLM 成本，收益却最大。**任何架构方案都应当以补上 G0 作为第一个 PR。**

### 1.3 必须先验证 G0/G1（15 分钟，不需要改代码）

```bash
# 验证 G0-①：identityMemos 有没有消费者
grep -rn "identityMemos" app/backend/apps/agents/src/modules/agents/context/*.ts
# 预期：只有 interface 定义 + spec，无 builder 读取

# 验证 G0-②：memoSnapshot 有没有读取方
grep -rn "getSessionMemoSnapshot\|memoSnapshot" app/backend/apps/agents/src --include=*.ts | grep -v spec
# 预期：只有 schema 定义与写入方，无 prompt 拼装方
```

```bash
# 验证 G1：用一个已存在的 memo 做检索
curl -s "$API/api/memos?agentId=<agentId>&limit=5" -H "Authorization: Bearer $TOKEN" | jq

curl -s -X POST "$API/api/memos/search" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"agentId":"<agentId>","query":"帮我排查一下部署失败的原因","progressive":true}'
# 预期：返回空数组（content 里不会有这一整句）
```

如果两条都确认，那么本次改造的最高优先级就是**接通 G0 + 修 G1**——它比"换一个更先进的记忆系统"收益大一个数量级，因为数据早已在库里。

---

## 2. 外部方案：取哪一段，不取哪一段

> 全部数字取自 `/Users/van/Workspace/learn` 五份分析文档，并保留原文的限定语（厂商 benchmark 一律不作为选型依据）。

### 2.1 能力对照

| 维度 | Graphiti | Mem0 v3 | Hy-Memory 2.0 | MemPalace | MemOS 2.0 |
|---|---|---|---|---|---|
| 本质 | 时序知识图谱引擎（Zep 内核） | 记忆中间件 | **写入层**样板 | verbatim RAG + MCP | 双线记忆层（云/TS 插件） |
| 存储 | Neo4j/FalkorDB/Neptune | 向量库 ×15 + SQLite history | Chroma+Kuzu 可换 | 单 Chroma + SQLite KG | Neo4j+Qdrant / SQLite |
| 写路径 LLM 次数 | **10–30 次/条**（实测 ~14、$0.005/条） | **1 次/条**（$3.55–5.34/千次） | 92 次/50 段对话、$5、11 分钟 | **0 次** | 每轮若干次（LLM 自评） |
| 读路径 | 向量+BM25+BFS 三路 + 5 种 reranker，**查询期零 LLM** | 向量召回 + BM25/实体只改排序 | 向量+图 | 向量 + metadata where | 向量+FTS5+tag，RRF k=60 |
| 时间/失效 | 4 时间戳，纯时间比较，只标不删 | 无（`created_at` 不参与打分） | FACT 版本化 + superseded | valid_from/valid_to（补丁性） | V 值 30 天半衰期 |
| 多租户/隔离 | 仅 `group_id` 逻辑分区 | user/agent/run_id + filter | scope 校验了**不生效** | 无 | 本地隔离（A 线支持多租户） |
| 接入形态 | Python SDK + REST + `mcp_server/` | Python/TS SDK + MCP + FastAPI | Python SDK / HTTP / MCP | 47 个 MCP 工具（stdio） | A: REST/Cloud；B: **TS 原生插件** |
| 工程重量 | 重（图库+队列+embedder） | 中（pgvector/Qdrant 即可） | 重（30B 模型 BF16≈60GB） | 轻（单机 Python） | 中/重 |

### 2.2 直接借用的 7 个机制

| 机制 | 来源 | 我们怎么用 | 成本 |
|---|---|---|---|
| **双时间轴（简化 2+2）** | Graphiti | `validFrom/validTo`（世界）+ `recordedAt/supersededAt`（认知） | 字段级，0 成本 |
| **失效＝时间比较 + 只标不删** | Graphiti | 写新事实时同 `subject+predicate` 旧条目置 `validTo` | 一条更新语句 |
| **抽取与裁决分离** | Graphiti | LLM 只输出候选事实 JSON；冲突判定用代码（同主语+同谓词+时间比较） | 避免第二次 LLM |
| **异步 add 返回 eventId** | Mem0 | 写入走既有 `queue:memo:write:commands`，不阻塞主链路 | 复用现成队列 |
| **history 变更日志** | Mem0 | 每次 supersede 写 `memory_events`（谁改的、旧值、reason） | 1 张表 |
| **渐进四层唤醒** | MemPalace | L1 身份 50–100 tok → L2 摘要 15 条 → L3 详情走工具 | 正好匹配现有 MCP 渐进加载 |
| **价值驱动检索 + 衰减** | MemOS | `score = 0.6·cos + 0.4·salience`，`salience` 由 run 结果回流；半衰期 30 天 | 复用 `agent_run_scores` |

### 2.3 明确不做的 6 件事

| 不做什么 | 原因 |
|---|---|
| 引入 Neo4j / 图数据库 | Graphiti 自托管等于自己搭一套；我们的关系查询（"谁负责什么"）用 `scope` + 标签足够；图是 P3 按需项 |
| 引入独立向量数据库 | Mongo Community 7 无向量索引，但**单 agent 记忆量级 ≤ 数万条**，Node 内暴力余弦（1024 维 × 5k ≈ 5ms）完全够；超过再换 Qdrant/Redis Stack |
| 照搬 Mem0 的 ADD-only | 分析明确指出：OSS 打分公式里**没有时间衰减**，"新事实会盖过旧事实"在代码里并不成立；矛盾事实共存 |
| 照搬 Hy 的 30B writer | 单条写入 92 次调用/$5 是为"离线批量精修"设计的，与"每 run 一次"在线场景不匹配；我们只在 P2 用 lite 规则 + 1 次小模型 |
| 把 MemPalace 的 AAAK 当压缩技术 | 原文实测丢掉决策、情绪误标、55 字符截断，作者自己在注释里写 NOT lossless |
| 用 benchmark 选型 | 五份文档一致结论：厂商自测与第三方差距可达 45 分（Mem0 92.5 vs 49.0），只能拿自己数据复测 |

### 2.4 openrig 的两条硬教训

1. **`ready ≠ 已提交`**：写入必须带幂等键（`attemptId`）并校验"确实落库"，不能像 `rig send` 那样返回 `ok:true` 而消息还停在输入框。
2. **压缩有损且只有被压缩者知道**：总结类记忆必须保留 `provenance`（来源 runId/messageIds），能反向溯源，否则恢复后 agent "以为自己什么都知道"。

---

## 3. 目标架构

### 3.1 分层模型（3 层 × 3 scope）

```
┌──────────────────────────────────────────────────────────────────────┐
│  L1 Core（常驻，每轮注入，稳定前缀）                                  │
│  identity 内核 / 价值观 / 边界 / 当前承诺 / 自传体索引                │
│  ← 现有 memo(identity, achievement, criticism, evaluation) 渲染而来    │
├──────────────────────────────────────────────────────────────────────┤
│  L2 Episodic（检索式，事件与决策）                                    │
│  会议决议 / 任务复盘 / 交接说明 / 事故时间线                          │
├──────────────────────────────────────────────────────────────────────┤
│  L3 Semantic（检索式，事实与经验，带失效）                            │
│  代码约定 / 项目事实 / 用户偏好 / 经验教训 / 业务口径                  │
└──────────────────────────────────────────────────────────────────────┘
        scope = self(agentId) | team(项目 projectId) | org   （⚠️ plan/meeting 为旧思路已废弃，见 P-004）
```

> 团队记忆**不是第四层**，而是所有层上的一个 scope 维度。理由：会议决议属于 team scope 的 Episodic，代码约定属于 team scope 的 Semantic；分成两层会让检索要跨 4 类 provider，复杂度翻倍。

**L0 工作记忆**保持现状（`AgentSession.runSummaries` + `memoSnapshot`），不纳入 SPI，因为它不需要检索、不需要跨会话。

### 3.2 总体数据流

```mermaid
flowchart TB
  subgraph 写入
    R[run / meeting 结束] --> H[LifecycleHook task.completed]
    H --> E[MemoryExtractor: 1 次 LLM 抽取候选事实]
    E --> Q[(Redis queue: memory:extract)]
    Q --> A[MemoryArbiter: 规则裁决<br/>去重·冲突·promote]
    A --> M[(agent_memories 真相源)]
    A --> EV[(memory_events 审计)]
    A --> IDX[派生索引: 向量/外部 provider]
  end
  subgraph 检索
    T[step.before / 装配上下文] --> P[MemoryPlanResolver<br/>agent.config.memory → role preset → scenario 默认]
    P --> RT[MemoryRouter]
    RT --> N1[NativeProvider: 关键词+结构化]
    RT --> N2[NativeProvider: 向量暴力余弦]
    RT --> X1[外部 Provider: mem0 / memos / graphiti]
    N1 --> F[HybridRanker: 融合+衰减+scope 邻近]
    N2 --> F
    X1 --> F
    F --> B[BudgetTrimmer]
    B --> INJ[L1 Core 块 + L2/L3 命中块 + Self-State 三元组]
  end
```

### 3.3 核心接口（Memory SPI）

```ts
// app/backend/apps/agents/src/modules/memory/contracts/memory-provider.interface.ts

export type MemoryTier = 'core' | 'episodic' | 'semantic';
export type MemoryScopeType = 'self' | 'team' | 'org';

export type MemoryCapability =
  | 'keyword'      // 关键词/结构化召回
  | 'vector'       // 语义召回
  | 'graph'        // 关系跳转
  | 'temporal'     // 时间效度（validFrom/validTo）
  | 'extract'      // 写入侧抽取
  | 'team'         // 跨 agent 共享
  | 'audit';       // 变更审计

export interface MemoryScope {
  type: MemoryScopeType;
  /** self → agentId；team → teamId/planId/meetingId；org → 'default' */
  id: string;
}

export interface MemoryRecord {
  id: string;
  agentId: string;                 // 记忆归属者（self scope 的主键）
  scope: MemoryScope;
  tier: MemoryTier;
  kind: MemoryKind;                // identity|commitment|decision|fact|preference|lesson|artifact|meeting_minute
  content: string;                 // 渲染给 LLM 的文本（≤ 200 字）
  structured?: Record<string, unknown>;  // subject/predicate/object 等
  /** 双时间轴：世界何时为真 / 我何时知道 */
  temporal: {
    validFrom?: string;
    validTo?: string | null;       // null = 仍然有效
    recordedAt: string;
    supersededAt?: string;
  };
  salience: {
    importance: number;            // 0-1，写入时判定
    accessCount: number;
    lastAccessedAt?: string;
    outcomeScore: number;          // 由 run 结果回流，-1..+1
  };
  provenance: {
    source: 'run' | 'meeting' | 'chat' | 'manual' | 'import';
    refId?: string;
    runId?: string;
    messageIds?: string[];
    provider?: string;
  };
  status: 'candidate' | 'active' | 'superseded' | 'archived';
  tokens: number;
  embedding?: number[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MemoryRecallRequest {
  agentId: string;
  scopes: MemoryScope[];
  tiers: MemoryTier[];
  query: string;
  /** 拆好的检索词，避免 G1 那种整段文本当 query */
  keywords: string[];
  topK: number;
  maxTokens: number;
  filters?: { kinds?: MemoryKind[]; validOnly?: boolean };
}

export interface MemoryHit {
  record: MemoryRecord;
  score: number;
  scoreDetail?: { cosine?: number; keyword?: number; recency?: number; importance?: number; scope?: number };
  providerId: string;
}

export interface MemoryWriteRequest {
  records: Array<Omit<MemoryRecord, 'id' | 'createdAt' | 'updatedAt'>>;
  /** 幂等键：runId 或 meetingId + attempt，防重复写入 */
  attemptId: string;
  mode: 'append' | 'supersede';
}

export interface MemoryProvider {
  readonly id: string;                       // 'native' | 'mem0' | 'memos' | 'graphiti' | 'hy'
  readonly capabilities: ReadonlyArray<MemoryCapability>;
  health(): Promise<{ ok: boolean; detail?: string }>;
  recall(req: MemoryRecallRequest): Promise<MemoryHit[]>;
  write?(req: MemoryWriteRequest): Promise<{ accepted: number; eventId?: string }>;
  forget?(req: { agentId: string; recordIds?: string[]; scope?: MemoryScope }): Promise<void>;
  /** 重建派生索引（D1：外部 provider 必须可重建） */
  rebuild?(req: { agentId?: string; since?: string }): Promise<void>;
}
```

**契约约束（写进单元测试）**：

1. `recall` 必须返回 `scoreDetail`，可解释（Mem0 的 `explain=True` 教训）。
2. `capabilities` 在注册时校验：`MemoryPlanResolver` 若解析出某 tier 需要 `vector`，而该 provider 不声明该能力 → **启动期 fail-fast**（openrig 教训：不静默降级）。运行期异常才允许 fallback 到 `native`。
3. `write` 必须接受 `attemptId` 并保证幂等。

### 3.4 数据模型

```ts
// app/backend/apps/agents/src/schemas/agent-memory.schema.ts
@Schema({ timestamps: true, collection: 'agent_memories' })
export class AgentMemory {
  @Prop({ required: true }) id: string;
  @Prop({ required: true, index: true }) agentId: string;
  @Prop({ required: true, enum: ['self','team','org'] }) scopeType: string;
  @Prop({ required: true }) scopeId: string;
  @Prop({ required: true, enum: ['core','episodic','semantic'] }) tier: string;
  @Prop({ required: true }) kind: string;
  @Prop({ required: true }) content: string;
  @Prop({ type: Object }) structured?: Record<string, unknown>;
  @Prop({ type: Object }) temporal: { validFrom?: Date; validTo?: Date | null; recordedAt: Date; supersededAt?: Date };
  @Prop({ type: Object }) salience: { importance: number; accessCount: number; lastAccessedAt?: Date; outcomeScore: number };
  @Prop({ type: Object }) provenance: Record<string, unknown>;
  @Prop({ enum: ['candidate','active','superseded','archived'], default: 'candidate' }) status: string;
  @Prop({ type: [Number], select: false }) embedding?: number[];   // 默认不返回，减少传输
  @Prop({ type: Number }) tokens: number;
  @Prop({ type: [String], default: [] }) tags: string[];
  /** 去重指纹：hash(kind + 归一化 content + scope) */
  @Prop({ required: true }) dedupKey: string;
}
```

索引（成本关键，缺一个就全表扫）：

```ts
// 主检索：按 agent + scope + 层 + 状态
AgentMemorySchema.index({ agentId: 1, scopeType: 1, scopeId: 1, tier: 1, status: 1, 'temporal.validTo': 1 });
// 排序：salience 衰减
AgentMemorySchema.index({ agentId: 1, 'salience.outcomeScore': -1, 'salience.lastAccessedAt': -1 });
// 幂等
AgentMemorySchema.index({ dedupKey: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
// 团队检索
AgentMemorySchema.index({ scopeType: 1, scopeId: 1, tier: 1, status: 1, 'temporal.validTo': 1 });
```

> **中文检索的现实约束**：MongoDB 的 `$text` 对中文按空格切分，不可用。v1 方案是 **关键词数组 + 向量**双路：写入时用规则 + LLM 抽取产出 `keywords[]`（2–6 个），检索时对 `keywords` 做 `$in` 精确匹配（高准确率）+ 对 `content` 做 `$regex` 兜底（仅当关键词 < 3 个），再与向量结果 RRF 融合。**不要再用"整段 query 当正则"**。

### 3.5 写入链路

```mermaid
sequenceDiagram
  participant RT as runtime-orchestrator
  participant HK as LifecycleHook(task.completed)
  participant EX as MemoryExtractor
  participant Q as Redis queue:memory:extract
  participant AR as MemoryArbiter
  participant DB as agent_memories
  participant EV as memory_events

  RT->>HK: run 结束（含 outcome / score / messages）
  HK->>EX: 触发（先去重：本 run 是否已抽取？）
  EX->>EX: 规则预筛（无输出/纯寒暄/失败无信息 → 跳过）
  EX->>Q: 入队 1 次小模型抽取任务（attemptId=runId）
  Q->>EX: 消费：输出候选事实 JSON（≤ 5 条）
  EX->>AR: 候选 + provenance
  AR->>AR: dedupKey 去重 → 同主语/谓词冲突 → 时间比较 supersede
  AR->>DB: upsert(candidate/active)
  AR->>EV: 记录变更（old/new/reason/actor）
```

**抽取 prompt 输出契约（强约束 JSON）**：

```json
{
  "facts": [
    {
      "kind": "fact|decision|preference|lesson|commitment",
      "content": "≤120 字陈述句",
      "subject": "项目/模块/人",
      "predicate": "事实谓词",
      "object": "值",
      "validFrom": "ISO 或 null",
      "importance": 0.0,
      "keywords": ["三","到","六","个"],
      "scopeHint": "self|team"
    }
  ],
  "noMemory": false,
  "reasonIfEmpty": "..."
}
```

**成本闸门（务必实现，否则抽取成本会失控）**：

| 闸门 | 规则 | 目的 |
|---|---|---|
| G-1 | 只有 `status=completed` 且 `outputTokens > 200` 的 run 才抽取 | 跳过早失败/空跑 |
| G-2 | 同一 agent 同一 10 分钟内最多 5 次抽取，超出合并成 1 次批量调用 | 高频短任务批处理 |
| G-3 | 抽取用**最小可用模型**（`config.memory.extract.model`，默认取 agent 模型池中成本最低档） | 成本 |
| G-4 | 候选 5 条中 `importance < 0.45` 直接丢弃不落库 | 抗噪音（Hy 的 2142 条里 12% 机械噪音） |
| G-5 | agent 自身只能写 `candidate`；`core` 与 team 记忆需审核位 promote | 抗记忆投毒（MINJA 类注入成功率 70% 量级） |

### 3.6 检索链路

```
query 构造（关键修复 G1）
  ├─ 显式：任务标题 + 最近一条用户消息（各作为独立 query）
  ├─ 抽取：当前 run 的 intent / 实体 / 文件路径 / 人名 / 错误码
  └─ 扩展：当前 session 的 openIssues + 未完成 commitment 的 subject

两路并行召回
  ├─ 关键词路：keywords $in（权重高） + content $regex 兜底
  └─ 向量路：embed(query) × 暴力余弦（agent 内 ≤ N 条，带 LRU 缓存）

融合（RRF, k=60）
  score = Σ 1/(k + rank_i) 后归一
  再乘业务因子：× (0.7 + 0.3·importance) × recency(Δt, 半衰期 30d) × scopeProximity
```

**`scopeProximity`**：`self`=1.0，`team`=0.9，`org`=0.6（⚠️ 原「同一 plan/meeting / 不同计划」的细分已按 P-004 废弃，`team` 统一为项目一级）。这样"本项目内沉淀的约定"会排在"公司通用规范"前面。

**预算裁剪**（`BudgetTrimmer`）：

| 层 | 默认预算 | 裁剪策略 |
|---|---|---|
| L1 Core | 400 tok | 硬上限，超出按 importance 截断段落（保留"当前承诺"） |
| L2 Episodic | 4 条 / 480 tok | 按分数取，单条 ≤ 120 tok |
| L3 Semantic | 6 条 / 600 tok | 同上 |
| Self-State | 150 tok | 固定 |
| **合计** | **≤ 1600 tok/run** | 超预算从 L3 末尾开始丢，`hardStop` 保底 |

### 3.7 注入链路（替换现有 `MemoryContextBuilder`）

保持 `ContextLayer = 'memory'` 不变（`context-block-builder.interface.ts` 无需改），只替换实现：

```ts
@Injectable()
export class MemoryContextBuilder implements ContextBlockBuilder {
  readonly layer = 'memory' as const;
  // 注意：改为 dynamic，避免 fingerprint 把记忆块当成"未变化"而跳过
  readonly meta = { scope: 'run', stability: 'dynamic' } as const;

  async build(input: ContextBuildInput): Promise<ChatMessage[]> {
    const plan = await this.resolver.resolve(input);        // §5
    const hits = await this.router.recall(input, plan);
    const packed = this.trimmer.trim(hits, plan.budget);
    this.usageTracker.record(input.context.runId, packed);  // 反馈闭环 G5
    return this.renderer.render(packed, plan);              // 分块 + 来源标注
  }
}
```

**渲染格式（关键：可解释、可溯源、可忽略）**：

```text
[记忆·身份内核 v12]（稳定，勿轻易改写）
- 我是 <name>，<role>，负责 <域>。决策偏好：<2 条>。边界：<2 条>。

[记忆·当前承诺]（来自 todo/commitment，逾期优先）
- 承诺给 <人>：<内容>（截止 <日期>，状态 <状态>）

[记忆·相关经验]（检索命中 4 条，score 降序）
1. (fact, 0.82, 2026-10-02, 来源 run:abc123) <内容>
2. ...
（如需全文：builtin.sys-mg.mcp.agent-memory.list；如需沉淀：...agent-memory.create）
```

> **prompt cache 友好性**：`identity` → `toolset` → `domain` → `collaboration` → `task` → `deduction` → `memory` 的现有顺序已是"静态→动态"，必须保持。记忆块永远在尾部，且格式固定（前缀字符串稳定），这样 provider 的 prefix cache（`cacheReadTokens` 已在 provider 里统计）不会被破坏。

### 3.8 "固定意识"：Self-State 三元组

用户原始痛点"没有固定的意识"，本质是**三个问题在新会话里答不上来**：

| 问题 | 数据来源 | 注入形态 | 预算 |
|---|---|---|---|
| **我是谁**（Who am I） | `identity` memo → 内核摘要（版本化，不随任务变） | 固定段落 + `kernelVersion` | 250 tok |
| **我在做什么**（What am I doing） | 当前 plan/session 的 `roleInPlan`、未完成 todo | 1–3 行 | 100 tok |
| **我欠谁什么**（What do I owe） | `commitment` 类记忆 + 逾期 todo | 列表，逾期标红 | 150 tok |

再加一条**反幻觉声明**（MemPalace/MemOS 都没做，但成本极低）：

```text
[记忆·自知] 本次检索未覆盖：<缺失维度>。对不确定的细节，应先检索或询问，不要编造。
```

**复盘闭环**（复用现成产物）：每 20 次 run 或每周，把 `achievement`/`criticism`/`evaluation` memo 聚合成一版新的 `identity` 内核 → `kernelVersion++` → 写 `memory_events`。这样"意识"是**可演进的**，而不是每次重来。

---

## 4. 配置体系：一套 schema 管住所有 agent

### 4.1 `agent.config.memory`（可选，缺省即默认）

```jsonc
{
  "memory": {
    "profile": "engineer",                    // 预设 id，见 §5.2
    "enabled": true,
    "tiers": {
      "core":     { "provider": "native", "inject": "always", "budgetTokens": 400 },
      "episodic": { "provider": "native", "topK": 4, "budgetTokens": 480, "scopes": ["self", "team"] },
      "semantic": { "provider": "native", "topK": 6, "budgetTokens": 600, "scopes": ["self", "team"] }
    },
    "extract": {
      "enabled": true,
      "model": "<modelId | null=自动取最低成本档>",
      "minImportance": 0.45,
      "maxFactsPerRun": 5,
      "batchWindowSec": 600
    },
    "team": {
      "shareKinds": ["decision", "lesson"],   // 哪些能写进 team scope
      "readKinds": ["decision", "fact", "meeting_minute"],
      "requireReview": true                   // team 记忆需人工/上级 promote
    },
    "budget": { "maxTokensPerRun": 1600, "maxHits": 12, "hardStop": true },
    "privacy": { "redact": true, "retentionDays": 365 },
    "observability": { "traceInjection": true, "recordUsage": true }
  }
}
```

### 4.2 解析优先级（`MemoryPlanResolver`）

```
agent.config.memory  →  rolePreset(roleCode)  →  scenarioDefault(scenarioType)  →  globalDefault
```
逐字段 merge（不是整体覆盖），保证"只配一个 `profile` 也能跑"。

### 4.3 前端成本（最低方案）

| 阶段 | UI | 成本 |
|---|---|---|
| v1 | Agent 编辑抽屉里一个 **JSON 文本框**（复用已有 `config` 读写） | 0.5 人日 |
| v2 | "记忆" Tab：profile 下拉 + 三个 tier 的开关/条数 + 一个"试检索"输入框（调试用，价值极高） | 2–3 人日 |
| v3 | 记忆浏览/失效标记/审核队列（团队记忆） | 3–4 人日 |

---

## 5. 角色 → 记忆预设（6 个档，覆盖 14 个 roleCode）

| profile | 覆盖 roleCode | core | episodic | semantic | 特殊策略 |
|---|---|---|---|---|---|
| `exec-kernel` | `executive-lead`, `system-builtin-agent` | 600 tok（决策偏好+边界+组织记忆） | 6 条（跨团队决议） | 4 条（战略事实） | team scope 读全量；写需 review |
| `planning` | `product-manager`, `management-assistant` | 400 | 6 条（历史计划成败） | 4 条（需求演进） | episodic 加权 recency（半衰期 14d） |
| `engineering` | `technical-architect`, `fullstack-engineer`, `devops-engineer`, `data-analyst` | 400 | 3 条 | **8 条**（代码约定/接口/坑） | 必开向量；关联 deduction 负反馈 |
| `assistant` | `administrative-assistant`, `human-exclusive-assistant`, `meeting-assistant` | 300 | 4 条（会议决议） | 3 条（偏好） | 偏好类 importance 抬高；TTL 短 |
| `hr` | `human-resources-manager` | 300 | 4 条（评价事件，时间线必开） | 2 条 | **禁止**读其他 agent 的 `criticism`；audit 必开 |
| `default` | 其余（`marketing-strategist` 等） | 300 | 3 条 | 3 条 | 全默认 |

> 设计意图：工程师要"事实密度"，高管要"决策上下文"，助理要"人"，HR 要"时间线 + 权限"。这四类诉求差异最大，其余角色用默认档即可——**不要把 14 个角色做成 14 套配置**，维护成本会失控。

---

## 6. 场景 → 方案推荐矩阵（本方案核心交付）

### 6.1 九个场景

| # | 场景（`scenarioType` / 业务） | 记忆痛点 | 推荐方案 | 写入 | 检索 | 预算 | 增量成本 |
|---|---|---|---|---|---|---|---|
| **S1** | 会议协作 `meeting` | 会开完就忘；下轮不知道上轮定了什么 | **A 原生增强**：L1 + Episodic[meeting_minute] + Team scope | 会议结束 1 次抽取（决议/待办/分歧） | 关键词为主 + 向量，`meetingId` 邻近加权 | 1200 tok | 0（复用 Mongo） |
| **S2** | 任务规划 `orchestration:planner` | 不知道同类计划上次怎么失败的 | A + Team 计划决策共享 | 计划完成/重规划时抽取"决策+理由" | 向量召回历史计划 + `lesson` 优先 | 1400 tok | 1 embed/次 |
| **S3** | 代码执行 `orchestration:executor` | 不知道代码约定、上次踩的坑 | A + **强向量** + Deduction 联动 | 仅当产生新结论时抽取（G-1 闸门） | 8 条 semantic + 文件路径关键词 | 1600 tok | 1 LLM/run |
| **S4** | 运维/事故 | 事故时间线、变更记录 | A + Episodic 时间线（Graphiti 式 2+2 时间戳） | 每次事故强制抽取 | 时间范围 + 服务名 | 1400 tok | 低 |
| **S5** | 单聊/问答 `chat` | 用户偏好、口径 | **A-lite**：L1 + 关键词，不开向量 | 每周聚合一次（不是每轮） | keywords `$in` | 800 tok | ≈0 |
| **S6** | Agent 间协作 `inner-message` / `discussion` | 交接信息丢失 | **B 团队记忆网**：Team scope + 短 TTL（7d） | 交接/确认/阻塞时写 | scope=team 强制过滤 | 600 tok | 0 |
| **S7** | 知识沉淀/研究 `topic` | 知识散落在文档 | A 或 **F 外接 memos**（文档型 verbatim RAG） | 离线批量 | 向量 + 文档锚点 | 1600 tok | 外接则 +1 服务 |
| **S8** | 人事/绩效（`achievement`/`criticism`） | 评价缺时间线，易被覆盖 | A + **时间线审计**（禁改写，只追加） | 事件驱动追加 | 时间范围 + 人 | 800 tok | 0 |
| **S9** | 高管决策 | 跨团队决议、授权边界 | **A + 可选 E Graphiti**（关系型"谁承诺了什么"） | 决议落 core + team | 关系跳转 2 跳 | 1000 tok | 上 Graphiti 则 +3–4 周 |

### 6.2 方案代号（供配置 `profile`/`provider` 引用）

| 代号 | 方案 | 构成 | 适用 | 人日 | 运行成本 |
|---|---|---|---|---|---|
| **A-lite** | 原生轻量 | 关键词检索 + L1 内核 + Self-State | S5，低风险角色 | 8 | ≈0 |
| **A** | **原生增强（推荐默认）** | A-lite + 向量 + 抽取 + 双时间轴 + 反馈闭环 | S1–S4、S7–S9 | 20 | 1 次小模型/run + embedding |
| **B** | 团队记忆网 | A + team/org scope + 审核 promote | S1/S2/S6 | +5 | ≈0 |
| **C** | 外接 Mem0 | `MemoryProvider` adapter → Mem0（向量+实体，1 次 LLM/写） | 高写入"偏好/事实"型 SaaS | +4 + 1 服务 | $3.55–5.34/千次 add |
| **D** | 外接 Graphiti | adapter → REST/MCP（图 + 4 时间戳） | S9、合同/台账/组织关系 | +6 + Neo4j | $5/千条（4o-mini），10–30 次 LLM/条 |
| **E** | 外接 MemOS（TS 插件线） | adapter → 本地插件 API | 经验复用、TS 原生集成 | +5 | 每轮数次 LLM（自评） |
| **F** | 外接 memos/MemPalace 风格 | adapter → MCP/HTTP，verbatim RAG | 知识库、隐私本地化 | +4 + 1 服务 | 0 LLM 写入 |

**推荐落地顺序：A-lite → A → B；C/D/E/F 作为 P3 按场景插拔，不进入主链路。**

---

## 7. 外部方案接入规范（P3 才做，但接口现在就定死）

### 7.1 通用适配器骨架

```ts
// modules/memory/providers/mem0.provider.ts
@Injectable()
export class Mem0Provider implements MemoryProvider {
  readonly id = 'mem0';
  readonly capabilities = ['vector', 'extract', 'team'] as const;  // 注意：无 'temporal' / 无 'audit'

  async recall(req: MemoryRecallRequest): Promise<MemoryHit[]> {
    // 1. filters 必须带 scope（Mem0 的 scope 必须放 filters 里，否则跨租户泄漏）
    // 2. explain=true 拿 score_detail
    // 3. 结果映射回 MemoryRecord，provenance.provider='mem0'
  }

  async write(req: MemoryWriteRequest) {
    // 1. 幂等：外部 requestId = attemptId
    // 2. 异步：只关心 eventId，不阻塞 run
    // 3. 失败：抛错，由 router fallback 到 native（但 native 仍要写，见 D1）
  }
}
```

### 7.2 接入每个方案的硬性前置检查

| provider | 必须确认 | 不满足就放弃 |
|---|---|---|
| Mem0 | 自托管 pgvector/Qdrant 可用；`_delete_memory` 的 history 保留原文问题是否合规；遥测默认开启需关闭 | 合规敏感场景 |
| Graphiti | Neo4j/FalkorDB 运维能力；能否接受 10–30 次 LLM/条；`search()` 默认不过滤失效边 → 必须显式传 filter | 高频写入场景 |
| MemOS | telemetry 默认 enabled 需关；SQLite 纯 JS 暴力余弦 ~10 万行上限；双线漂移风险 | 大规模 |
| Hy-Memory | 30B writer（FP8≈30GB）算力；scope 校验不生效 → 必须前置网关鉴权 | 无 GPU |
| memos / MemPalace | 无多租户 → 必须一租户一实例；MCP 只有 stdio → 需要进程守护 | 多租户 SaaS |

### 7.3 降级与回退（不许静默）

| 情况 | 行为 |
|---|---|
| 外部 provider 启动期 health 失败 | **fail-fast**，该 tier 标记 `degraded`，路由回 native，并在 Agent 详情页显示黄色告警 |
| 运行期 recall 超时（默认 800ms） | 单次降级 native，记录 `memory_degraded` 事件（带 provider/原因） |
| 写入失败 | 重试 3 次（指数退避）→ 死信 `queue:memory:dead-letter` → 告警；**native 写入不受影响**（D1） |

---

## 8. 实现成本

### 8.1 工程人日（按阶段）

| 阶段 | 内容 | 交付物 | 人日 |
|---|---|---|---|
| **PR-0 接线** | 接通 `identityMemos` 注入 + 修 `getTaskMemoryContext` 检索 + 处理 `memoSnapshot` + V1 用例 | **现有记忆第一次真正生效** | **1.5** |
| **P0 基座** | `agent-memories` schema + SPI 接口 + Registry + `MemoryPlanResolver` + `NativeProvider`（关键词路）+ `MemoryContextBuilder` 替换 + `usageTracker` + 单测 | 记忆可配置、可追溯、G0/G1 根治 | **8** |
| **P1 质量** | 向量路（`embed` 接入 `@ai-sdk`，1 人日）+ HybridRanker + BudgetTrimmer + `MemoryExtractor`（1 次 LLM）+ `MemoryArbiter`（去重/冲突/时间戳）+ Self-State 三元组 + Core 内核渲染 | 真正"有记忆" | **12** |
| **P2 团队** | team/org scope + 审核 promote + 交接/会议决议抽取 + 权限校验 | 团队协作记忆 | **5** |
| **P3 外接** | 每接一个 provider 3–6 人日 + 1 个服务部署 | 按场景选装 | **4–6 / 个** |
| **P4 治理** | 记忆浏览/审核 UI + 遗忘/保留策略 + PII 脱敏 + 质量评估看板 | 可运营 | **8** |

**MVP（P0+P1）= 20 人日**，能覆盖 §6 中 9 个场景里的 7 个。

### 8.2 运行成本

| 项 | 量级 | 说明 |
|---|---|---|
| 写入抽取 | **1 次小模型 / run**（输入 ~1200 tok、输出 ~300 tok） | 1 万 run/天 ≈ 12M in + 3M out；小模型 ≈ **$5–10/天**。若开 G-1/G-2 闸门可降到 1/3 |
| Embedding | 每次写入 1 条 + 每次检索 1 条 | 1 万 run/天 ≈ 2 万次 × ~60 tok ≈ **$0.1–0.3/天**，可忽略 |
| 记忆回读 | ≤ 1600 tok/run 额外输入 | 1 万 run/天 ≈ 16M tok ≈ **$2–8/天**（取决于模型档位） |
| 基础设施 | **0 新增**（复用 MongoDB + Redis + MinIO） | 只有 P3 外接时才 +1 服务 |
| 存储 | 1 万 run/天 × 5 条 × 2KB ≈ 100MB/天 | 需 `retentionDays` + `archived` 归档 |

> **对照**：同等写入量下 Graphiti 约 $50/天（$0.005/条 × 1 万），Mem0 约 $35–53/天。**D2 决策（1 次 LLM）是成本上的决定性差异。**

### 8.3 迁移成本

| 事项 | 方式 | 人日 |
|---|---|---|
| 现有 memo 回填 | 一次性脚本：`identity/achievement/criticism/evaluation` → `core`；`topic` → `semantic`；`history` → `episodic` | 1 |
| 双读过渡 | 新 `MemoryContextBuilder` 读 `agent_memories`；`memo.getTaskMemoryContext` 保留为 fallback，2 个版本后删除 | 0（开关控制） |
| 向量回填 | 全量 embed 一次，按 agent 分批（10 条/批） | 0.5 |

---

## 9. 可观测性与验收

### 9.1 指标（写入 `agent_action_logs` 或新集合 `memory_usage`）

| 指标 | 目标 |
|---|---|
| `memory.recall.hitRate` | > 40%（当前仅 `runSummaries` 可用，memo 命中率 ≈ 0） |
| `memory.recall.emptyRate` | < 60% |
| `memory.inject.tokens` P95 | < 1600 |
| `memory.write.acceptRate` | > 30%（抽取候选被接受比例，太低说明抽取 prompt 差） |
| `memory.conflict.supersedeRate` | 5–15%（为 0 说明冲突检测失效） |
| `memory.degrade.count` | 有变化必须告警 |
| `memory.usage.citedRate` | 注入记忆在后续消息中被引用/使用的比例 |

### 9.2 验收用例（必须先写测试）

| # | 用例 | 断言 |
|---|---|---|
| V1 | 写入 3 条事实，用同义不同词检索 | 命中 ≥ 1（当前必失败，证明 G1 修复） |
| V2 | 写入"部署端口是 8080"，后写"部署端口改为 9090" | 旧条 `validTo` 非空、`status=superseded`；检索只返回 9090 |
| V3 | 同 run 重复触发抽取（相同 attemptId） | 只落 1 份（幂等） |
| V4 | agent 尝试写 `core` 记忆 | 拒绝，返回需审核 |
| V5 | 预算设为 300 tok，写入 20 条 100 tok 记忆 | 注入 ≤ 300 tok，且 Core 优先保留 |
| V6 | mock 外部 provider 超时 | 800ms 内降级 native，记录 degrade 事件，run 不失败 |
| V7 | 新会话首次 run | 能注入"我是谁/我在做什么/我欠谁什么"三段 |

---

## 10. 风险与对策

| 风险 | 概率 | 影响 | 对策 |
|---|---|---|---|
| **记忆投毒**（agent 写入虚假事实，被其他 agent 读到） | 中 | 高 | G-5：agent 只能写 `candidate`；team 记忆 `requireReview`；`provenance` 必填；`importance` 上限约束 |
| **抽取成本失控** | 高 | 中 | G-1~G-4 闸门 + `batchWindowSec` 批量 + 预算告警 |
| **中文向量效果差** | 中 | 中 | 选型先在真实 memo 上复测 Recall@5；多语言 embedding（bge-m3 类）优先于英文小模型 |
| **双写不一致**（native vs 外部） | 高（若做双写） | 高 | D1：外部只做派生索引 + `rebuild()` 必选实现；任何 provider 挂了 native 仍可用 |
| **prompt cache 失效导致成本上升** | 中 | 中 | 记忆块固定尾部 + 固定前缀；监控 `cacheReadTokens` 占比，跌破 30% 告警 |
| **Mongo 暴力余弦上规模** | 低（当前量级） | 中 | 单 agent ≤ 1 万条时 < 50ms；超过阈值（`memory.vector.backend`）切 Qdrant/Redis Stack，接口不变 |
| **隐私/合规**（记忆含用户 PII） | 中 | 高 | `privacy.redact`、`retentionDays`、`forget` API 级联到 embedding 与派生索引、`memory_events` 保留审计 |
| **benchmark 误导选型** | 高 | 中 | 不采纳任何厂商分数；上线前用自己 50 条真实任务做 A/B（命中率 + run 成功率） |

---

## 11. 与现有代码的改动清单

### 11.0 PR-0：接通 G0 + 修 G1（1–2 人日，建议先合）

| 文件 | 改动 |
|---|---|
| `.../agents/context/memory-context.builder.ts` | 读取 `input.identityMemos`，把 identity 内核渲染为固定段落（≤400 tok，带 `kernelVersion`） |
| `.../agents/agent-executor.service.ts:2216` | 复用已查出的 `identityMemos`，避免二次查询 |
| `.../memos/memo.service.ts` `getTaskMemoryContext` | query 拆分：标题、最近一条用户消息、抽取关键词，分别 `$in`/`$regex` 检索再合并 |
| `.../runtime/runtime-orchestrator.service.ts:1251` | `memoSnapshot` 要么接消费者，要么删除写入（避免每 60s 无效 IO） |
| 新增 spec | `identityMemos` 必须出现在 `assembledContext.messages`；关键词检索 V1 用例 |

### 11.1 P0/P1 架构改动

| 类型 | 文件 | 改动 |
|---|---|---|
| 新增 | `apps/agents/src/schemas/agent-memory.schema.ts` | 记忆主表 + 索引 |
| 新增 | `.../memory/contracts/memory-provider.interface.ts` | SPI 接口 |
| 新增 | `.../memory/contracts/memory-plan.types.ts` | `ResolvedMemoryPlan` |
| 新增 | `.../memory/memory-provider.registry.ts` | 注册 + 启动期能力校验 |
| 新增 | `.../memory/memory-plan.resolver.ts` | 配置 → 计划（4 级 merge） |
| 新增 | `.../memory/memory-router.service.ts` | 召回编排 + 降级 |
| 新增 | `.../memory/memory-arbiter.service.ts` | 去重/冲突/时间戳 |
| 新增 | `.../memory/memory-extractor.service.ts` | 1 次 LLM 抽取 + 闸门 |
| 新增 | `.../memory/memory-usage-tracker.service.ts` | 注入记录 + 结果回流 |
| 新增 | `.../memory/providers/native.provider.ts` | 关键词 + 向量双路 |
| 新增 | `.../memory/memory.module.ts` | DI 装配 |
| 修改 | `.../agents/context/memory-context.builder.ts` | 改为委托 router（保留 `layer='memory'`） |
| 修改 | `.../agents/context/context.module.ts` | 注入 MemoryModule |
| 修改 | `.../agents/agent.service.ts` | `normalizeAgentConfig` 增加 `memory` 默认值与校验 |
| 修改 | `.../runtime/hooks/*`（新增 hook） | `task.completed` → 触发抽取 |
| 修改 | `.../memos/memo.service.ts` | `getTaskMemoryContext` 标 `@deprecated`，保留 fallback |
| 复用 | `queue:memo:write:commands` 模式 | 新建 `memory:extract` / `memory:write` 队列 |
| 复用 | `builtin.sys-mg.mcp.agent-memory.list/create` | 指向新 service（工具 ID 不变，避免 prompt 大改） |
| 修改 | `libs/models/src/v1/*-provider.ts` | 增加 `embed()`（走 `@ai-sdk/*` 的 `embed`，已有依赖） |
| 新增 | `apps/agents/src/modules/memory/*.spec.ts` | V1–V7 验收用例 |
| 修改 | `docs/feature/AGENT_MEMO.md` | 增加"记忆 SPI"章节 + 追溯表 |
| 新增 | `docs/plan/AGENT_MEMORY_PLUGGABLE_PLAN.md` | 待批准后拆 requirement |

---

## 12. 如果只做一件事

**先接通 G0，再修 G1（1–2 人日）。** 具体是三个小 PR：

1. `MemoryContextBuilder` 增加读取 `input.identityMemos`，把 identity 内核渲染成固定段落（同时去掉 `getIdentityMemos` 的重复查询）。
2. `getTaskMemoryContext` 的 query 从"整段文本"改为"关键词数组 + 分路 `$in`"，配合已有 memo 数据。
3. 给 `memoSnapshot` 找消费者（或直接删除写入，避免无效 IO）。

**为什么优先做这个**：数据已经在库里（identity / achievement / criticism / evaluation / history / topic 都在持续聚合），唯一缺的是"最后一公里"。这一步零新增基础设施、零新增 LLM 成本，却能让"角色身份固定"第一次真正生效——直接对应你说的"没有固定意识"。**架构重构（SPI + 向量 + 团队记忆）应该排在这三个 PR 之后。**

---

## 附录 A：术语

| 术语 | 含义 |
|---|---|
| tier | 记忆层级：core（常驻）/ episodic（事件）/ semantic（事实） |
| scope | 记忆归属：self（agent 自己）/ team（团队/计划/会议）/ org（组织） |
| salience | 记忆显著度：importance × recency × outcomeScore |
| supersede | 新事实替代旧事实（旧条置 `validTo`，不删除） |
| attemptId | 写入幂等键（runId / meetingId + 尝试序号） |
| RRF | Reciprocal Rank Fusion，多路召回融合（k=60） |

## 附录 B：参考

- `docs/feature/AGENT_MEMO.md` — 现有 memo 功能与 API
- `docs/technical/AGENT_MEMO_IDENTITY_DESIGN.md` / `AGENT_MEMO_EVALUATION_DESIGN.md` — Core 层数据来源
- `docs/technical/SESSION_CONTEXT_ARCHITECTURE.MD` — 六层上下文与 session 粒度
- `docs/technical/AGENT_LIFECYCLE_HOOK_TECHNICAL_DESIGN.md` — 写入挂载点
- `docs/plan/AGENT_CONFIG_JSON_EXTENSION_PLAN.md` — `agent.config` 承载方式
- `/Users/van/Workspace/learn/{Graphiti,Mem0,Hy-Memory-2.0,MemPalace,memos-2.0-stardust}-*分析.md`
- `/Users/van/Workspace/learn/openrig.md`
