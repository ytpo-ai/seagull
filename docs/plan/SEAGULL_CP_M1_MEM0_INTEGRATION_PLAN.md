# Plan: SEAGULL_CP_M1_MEM0_INTEGRATION（M1 · 外部 Mem0 接入 + 护栏 + 降级）

> 本文件是 [`SEAGULL_CONTROL_PLANE_PLAN`](./SEAGULL_CONTROL_PLANE_PLAN.md) 顶层 roadmap 的 **M1 里程碑 sub-plan**。
> M1 把外部 **Mem0** 作为记忆**内容真相源**接入，跑通「编排层 → Memory SPI → Mem0 adapter → 注入 → 评价回流」全链路，并保证**不丢护栏、不静默降级**。
>
> 上游决策依据：`docs/product/DECISIONS.md` D-031（外部 Mem0 内容真相源 + Mongo 编排元数据真相源）、D-013（第一版 Mem0 主力 + 独立 Python 服务 + HTTP）、`docs/product/CEO_REVIEW.md` B1（身份内核 Seagull 侧持久化）/ B6（记忆随行导出）；技术设计沿用 [`AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD`](../technical/AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD) §7（外部接入规范 + 降级回退）与 §3.3/§3.4（Memory SPI + 数据模型，真相源方向已按 D-031 修订）。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | 跨模块：[AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆）· [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（上下文注入） |
| 上游 roadmap | [SEAGULL_CONTROL_PLANE_PLAN](./SEAGULL_CONTROL_PLANE_PLAN.md) §4 M1 |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

M0 已兑现「身份固定」核心价值，并落下 `agent_memories` 编排元数据 schema + `MemoryProvider` SPI 接口（provider-agnostic）。M1 在此基础上接入外部 **Mem0** 作为记忆**内容真相源**：Mem0 只负责「存/检索内容」，Seagull 编排层负责「路由 / scope 隔离 / 注入组装 / 评价回流 / 审核态 / provenance」。

CEO 评审已明确三条不可让步约束，M1 必须逐条落实：

| 约束 | 依据 | 要求 |
|------|------|------|
| **护栏不丢**（CRITICAL #4） | `DECISIONS.md` D-031 · `MEMORY.md` §1 | G-5 防投毒（agent 只能写 `candidate`，`core`/team 需审核 promote）、provenance 溯源、scope 隔离，**全部上移 Seagull 编排层（Mongo 元数据）强制执行**，不依赖 Mem0 自身能力 |
| **降级不静默**（CRITICAL #3） | `DECISIONS.md` D-031 · `CEO_REVIEW.md` B1 | Mem0 recall 超时 → 只注入**身份内核**（Seagull 侧持久化）+ `memory_degraded` 标注 + 告警，**不静默丢失身份** |
| **scope 强制 filter** | `AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD` §7.2 | Mem0 的 scope 必须放 filter 里，否则跨租户泄漏 |

## 3. 目标

1. **接入 Mem0 自托管服务**：docker-compose 增加 Mem0（独立 Python 服务），遥测默认关闭（§7.2 硬性前置），并落地配置基座（`memory.config.ts` + `.env.example`）。
2. **实现 Mem0 HTTP adapter（`MemoryProvider` 实现）**：`recall`（scope 强制放 filter + `explain=true` 拿 scoreDetail + 映射 `MemoryRecord`）、`write`（幂等 `attemptId` + 异步 `eventId`）、`health`/`forget`/`rebuild`。
3. **落地编排层护栏（CRITICAL #4）**：`memory-router` + `registry`（启动期 capabilities fail-fast）+ `agent_memories` 审核态 promote + provenance + scope 权限校验（D-015）。
4. **降级不静默（CRITICAL #3 / B1）**：运行期 recall 超时（800ms）→ 仅身份内核 + `memory_degraded` + 告警；启动期 health 失败 → tier 标记 degraded + 告警；写入失败 → 重试 3 次指数退避 → 死信 + 告警。
5. **打通写入/评价回流 + B6 导出预留**：编排层写元数据 → SPI → Mem0 add → 回填 `memoryRefId` → 评价回流；预留 `MemoryExportService`（Mongo 元数据 + Mem0 内容快照）。

## 4. 执行步骤

1. [x] **Mem0 自托管服务接入 + 配置基座**：`docker-compose.yml` 增加 Mem0（从源码构建 v2.2.1，pgvector-only、无 Neo4j；LLM+embedder 走阿里云百炼 DashScope 国内端点 `qwen-plus` + `text-embedding-v3`）；新增 `src/config/memory.config.ts`（`MEM0_API_URL` / `MEM0_API_KEY` / `MEM0_TIMEOUT_MS`(默认 800) / `MEM0_MAX_RETRIES` / `MEM0_TELEMETRY=false` 等），同步更新 `.env.example`。✅ 已落地并端到端验证（见 `docs/development/AGENT_MEMO_REQ-002_DEVELOPMENT.md`）。

2. [x] **Mem0 HTTP adapter**：新增 `modules/memory/providers/mem0.provider.ts`，实现 `MemoryProvider`（`id='mem0'`、`capabilities=['vector','extract','team']`，无 `temporal`/`audit`）；`recall` scope 强制放 filter + `explain=true` + 结果映射 `MemoryRecord`（`provenance.provider='mem0'`）；`write` 幂等（`requestId=attemptId`）+ 异步 eventId + 失败抛错；HTTP 复用 axios（对齐 `opencode.adapter.ts` 超时/退避模式）。✅ adapter 已对齐 v2.2.1 端点（`/memories` + `/search` + `top_k` + `score_details`）。

3. [ ] **Memory Router + Registry + Module + 护栏**：新增 `memory/memory-provider.registry.ts`（注册 + 启动期 capabilities fail-fast）、`memory/memory-router.service.ts`（召回编排 + 降级入口）、`memory/memory.module.ts`（DI 装配，注册进 `app.module.ts`）。编排层护栏落在 Mongo `agent_memories`：G-5（agent 只写 `candidate`，`core`/team 需 promote → `active`）、provenance 必填、scope 三级 + 读权限校验（D-015）、`memoryRefId` 回填。

4. [ ] **降级不静默**：运行期 recall 超时（800ms）→ 只注入 Seagull 侧身份内核（`identity-kernel.renderer` 产物）+ `memory_degraded` + message-center `system_alert` 告警；启动期 health 失败 → tier degraded + 告警；写入失败 → 重试 3 次指数退避 → 死信 + 告警。⚠️ M1 降级目标为「仅身份内核」，native provider（关键词/向量路）留 M2。

5. [ ] **写入/评价回流 + B6 导出预留**：打通「编排层写元数据 → SPI → Mem0 add → 回填 `memoryRefId` → 评价回流（引用/评分）」服务方法；预留 `memory/memory-export.service.ts` 接口骨架（B6 = Mongo 元数据 + Mem0 内容快照），M5 完整实现。

6. [ ] **测试 + 文档**：V4（agent 写 `core` 被拒）、V6（mock provider 超时 → 800ms 内降级 + degrade 事件 + run 不失败）、scope 不泄漏断言、provenance/审核态单测、Mem0 adapter 契约单测；落地前用自有真实 memo 做小规模 A/B（命中率 + run 成功率）；更新 `AGENT_MEMO.md` 追溯表 + 回链 roadmap。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：M1 的「Mem0 接入 + 护栏 + 降级」是一条环环相扣的闭环（adapter 与护栏、降级无法拆成可独立验收的子交付物），故 **1 plan → 1 requirement**（与 roadmap §5「预计 requirement: 1–2」一致，取 1）。

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-002 | 外部 Mem0 接入 + 护栏 + 降级 | [AGENT_MEMO_REQ-002_MEM0_INTEGRATION](../requirement/AGENT_MEMO_REQ-002_MEM0_INTEGRATION.md) | in-progress |

## 6. 关键影响点

- **后端**（`apps/agents`）：新增 `modules/memory/providers/mem0.provider.ts`、`memory/memory-provider.registry.ts`、`memory/memory-router.service.ts`、`memory/memory-export.service.ts`、`memory/memory.module.ts`；新增 `src/config/memory.config.ts`。
- **数据库**：`agent_memories` 开始填充 `memoryRefId` + 审核态流转（candidate→active→superseded/archived）。
- **部署**：+1 Mem0 自托管 Python 服务（docker-compose + 监控/告警）。
- **API**：M1 主要为内部调用；视需要留调试/试检索端点支撑 A/B 验证（可选，默认不新增对外端点）。
- **测试**：V4/V6 + scope 隔离 + 护栏契约 + 敌意 QA（毒记忆、scope 越权）。
- **文档**：`AGENT_MEMO.md` 追溯表 + `AGENT_RUNTIME.md`（如涉及注入）+ 回链 roadmap §5。

## 7. 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| M1 是单向门（Mem0→原生不可逆） | 召回/合规/成本验证失败则迁移重 | 落地前用自有真实 memo 做小规模 A/B（命中率 + run 成功率），失败回退原生、接口不变 |
| Mem0 recall 在关键路径增加延迟 | 每次 recall 叠加 p99 | 800ms 超时 + 降级不静默；`memory.inject.latency` 埋点 |
| scope 配错 → 跨租户泄漏 | 记忆泄漏 | scope 强制放 filter + 读权限校验（D-015）+ 泄漏断言测试 |
| 护栏随「接 Mem0」丢失 | 记忆投毒/无审计 | 三条护栏全部上移编排层 Mongo 元数据强制执行（不依赖 Mem0） |
| Mem0 服务遥测默认开启 | 合规风险 | 部署配置强制关闭遥测；adapter `health()` 校验 |
| 依赖 | — | 依赖 M0（✅ `agent_memories` schema + `MemoryProvider` SPI 已交付）；为 M2（记忆注入）提供 recall 结果 + 降级语义 |

## 8. 备注

- 本 sub-plan 不承载实现级细节（adapter 方法签名最终形态、护栏服务方法命名、告警字段），下沉到 requirement + development。
- M1 的降级目标为「**仅身份内核**」（Seagull Mongo 持久化，B1），**不是** native provider——native 关键词/向量路是 M2 交付物，避免职责重叠。
- Mem0 硬性前置检查（§7.2）：自托管 pgvector/Qdrant 可用、`_delete_memory` history 保留原文合规、遥测默认开启需关闭。
- 与 roadmap §4 依赖关系一致：M1 依赖 M0，为 M2（Connector SPI + LLM Proxy 记忆注入）与 M5（记忆随行打包 B6）提供基础。
