# Plan: Seagull Agent 控制平面重定位（M0–M5 顶层 Roadmap）

> 本文件是「Seagull = Agent 控制平面」重定位的**顶层计划（roadmap）**，串联 6 个里程碑（M0–M5）。
> 依据 `docs/rules/REQUIREMENT.md` 的「1 plan ≤ 3 requirement」约束，本 roadmap 的每个里程碑在进入开发时**各自拆为独立 sub-plan + requirement**，本文件只承载里程碑级拆分与全局约束。

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | 跨模块：`AGENT_MEMO` / `AGENT_MG` / `AGENT_RUNTIME` / `USAGE_BILLING` / `AGENT_SKILL` / `CHANNEL`（详见 §5 拆分） |
| 上游产品文档 | [POSITIONING](../product/POSITIONING.md) · [DECISIONS](../product/DECISIONS.md) · [CEO_REVIEW](../product/CEO_REVIEW.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-14 |

## 2. 背景

产品已重定位为 **Agent 控制平面（Agent Control Plane）**：组织外部 Agent 工具（Pi / DeepSeek Harness / OpenCode / Codex / Kimi Work）基于角色长期协作，沉淀自我记忆与团队文化记忆，统一提供身份/角色注入、记忆整理、评价反馈、Skill 总结与 LLM 代理（渠道继承 + token 额度控制）。

CEO 评审（`docs/product/CEO_REVIEW.md`）的 6 处 CRITICAL GAP、3 条未决决策及后续「存疑遗留项」已全部收口，关键结论：

1. **记忆真相源**（D-031）：外部 Mem0 为记忆**内容**真相源，自研存储/检索不做；Mongo 为**编排层元数据**真相源（引用 ID + scope + 评价 + provenance + 审核态）。
2. **职级体系**（D-032）：4 级能力模型（`core_kernel`/`manager`/`executor`/`intern`）为产品唯一真相；`role-tier.ts` 为旧实现待迁移；委托方向 = 向下逐级、可越级。
3. **记忆 scope**（P-004）：`self`/`team(项目)`/`org(全局)` 三级；`plan/meeting` 已废弃。
4. 工作队列指派 = 领取为主 + 强制指派 + 停滞超时重派；交接只冻结新写入，在跑任务继续或显式转移。
5. 6 项实施约束（B1–B6）已记录于 `CEO_REVIEW.md` 裁决结果。

## 3. 目标

把已收敛的产品共识，拆成一条**可执行、依赖清晰、每步可独立验收**的里程碑序列，按 **M0 → M1 → M2 → M3 → M4 → M5** 顺序落地。核心原则：

- **先兑现「身份固定」核心价值**（M0，零新增基础设施）；
- **再接入外部 Mem0 作语义记忆真相源**（M1，依赖 M0）；
- **随后铺控制平面全链路**（M2–M5）。

> 依赖：M1 依赖 M0；M2 第 5 步「记忆注入」依赖 M1；M3 依赖 M2；M4 依赖 M3；M5 依赖 M1、M4。

## 4. 执行步骤（里程碑）

### 依赖总览

```
M0 记忆接线 + 编排层基座（身份固定，零新增基础设施）
   │
   ▼
M1 外部 Mem0 接入 + 护栏 + 降级（记忆语义闭环）
   │
   ▼
M2 Connector SPI + LLM Proxy（外部 agent 零改造接入）
   │
   ▼
M3 SDK 事件上报（全量细节回流）
   │
   ▼
M4 工作队列 + 领取/拉起 + 评价/Skill 闭环（协作 + 改进）
   │
   ▼
M5 岗位交接 + 人才市场预留
```

### M0 · 记忆接线 + 编排层基座

- **目标**：让已有身份数据第一次真正进 prompt，兑现「身份固定」核心价值。
- **交付物**：接通 `identityMemos` 注入 + 修 `getTaskMemoryContext` 检索（评审 G0/G1）；身份内核 Seagull 侧持久化（B1）；`agent_memories` 编排元数据 schema（引用 ID + scope + 评价 + provenance + 审核态 `candidate/active`）+ Memory SPI 接口（provider-agnostic）。
- **收口**：CRITICAL #4 的护栏数据模型基础。
- **影响点**：backend · db · test · docs。
- **依赖**：无。

### M1 · 外部 Mem0 接入 + 护栏 + 降级

- **目标**：Mem0 作为记忆内容真相源接入，且不丢护栏、不静默降级。
- **交付物**：Mem0 HTTP adapter（scope 强制放 filter）；审核态 promote + provenance + G-5 防投毒在编排层强制（CRITICAL #4）；降级不静默——超时→仅身份内核 + `memory_degraded` + 告警（CRITICAL #3）；记忆随行导出接口预留（B6）。
- **影响点**：backend · db · api · test · docs · 部署（+1 Mem0 服务）。
- **依赖**：M0。

### M2 · Connector SPI + LLM Proxy

- **目标**：外部 agent 零改造接入（D-001 核心价值）。
- **交付物**：`AgentConnector` SPI + registry + `internal` connector；`/v1/chat/completions` 8 步流水线（鉴权→渠道→额度→记忆注入→路由→转发→usage）；Agent API Key 生成/存储/过期/轮换（S3）；额度 v1 只告警（B5）。
- **收口**：CRITICAL #5——Proxy 通路指标/告警/runbook（鉴权失败率、额度命中、`llm.routed`、上游错误、注入延迟）。
- **影响点**：backend · api · db · test · docs。
- **依赖**：M1。

### M3 · SDK 事件上报

- **目标**：全量细节回流，供记忆/评价/Skill 使用。
- **交付物**：四类事件 schema + HTTP POST + eventId 幂等；`run.complete` 前 30s 冲刷窗口（B2）；`createSession` 幂等键（B3）；事件来源校验复用 Agent Key 鉴权（B4）。
- **收口**：S2 错误救援表（事件丢失重试/幂等）、S4 数据竞态。
- **影响点**：backend · api · db · test · docs。
- **依赖**：M2。

### M4 · 工作队列 + 外部 agent 领取/拉起 + 评价/Skill 闭环

- **目标**：多 agent 协作的「义务传递」+「外部 agent 领任务并启动执行」+ 行为改进闭环。
- **交付物**：
  - **工作队列**：需求/任务两种条目，领取为主 + 强制指派 + 停滞超时重派（owner/history/handoff/wake 状态机）。
  - **任务获取与拉起**（**已回退**，方向调整为本地 ConnectorClient(Rock，基于 DSH) + 认领模型 D-033，技术设计见 [`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD) v6）：
    - **形态 A**：领取任务端点 `GET /connectors/sessions/:id/tasks` + `POST .../tasks/:taskId/claim`，claim 幂等/冲突/租约 + owner sweep（对齐 tirith / agent-queue）；
    - **形态 B**：`HarnessPreset` / `ConnectorHarness` 两层契约 + registry（在 M2 `AgentConnector` SPI 之上扩展）+ 常驻 `ConnectorDaemon`（wake/probe/sweepStalled）+ cli-headless spawn + 进程生命周期兜底（exit/超时/崩溃/取消）+ 分布式调度；
    - **预留**：ACP / A2A transport、session token 级隔离（D-019 后续）；
    - **形态 C**：旧 opencode 专线收敛为 `HarnessPreset(transport='http-own')`。
  - **HR 自动考核（3 维）+ 记忆权重回流 + 模型建议**；**Skill 生命周期**（candidate→审核→active→deprecated）+ HR 周期提炼。
- **收口**：S2「owner 停滞」失败模式；D-028「完成=验收人接受」；claim 租约冲突/停滞 sweep；子进程崩溃/卡死兜底。
- **影响点**：backend · db · api · frontend（队列/考核 UI）· test · docs · 部署（daemon 常驻进程 + 分布式 Worker）。
- **依赖**：M3（事件上报）；领取/拉起层额外依赖 M2（`AgentConnector` SPI/registry 作为 harness 基座，已交付）。

### M5 · 岗位交接 + 人才市场预留

- **目标**：换岗继承 + 可打包分发的架构余地。
- **交付物**：交接流程（冻结记忆/新任务，在跑任务继续或显式转移）+ `AgentHandover` 记录 + 归档态；记忆随行打包完整实现（B6 = Mongo 元数据 + Mem0 内容快照）。
- **影响点**：backend · db · frontend（交接 UI）· api · test · docs。
- **依赖**：M1、M4。

## 5. Requirement 拆解

> 依 `docs/rules/REQUIREMENT.md`：1 个 plan 最多 3 个 requirement，超过应拆多个 plan。本 roadmap 的每个里程碑粒度较大，**执行到对应阶段时各自落独立 sub-plan**（1 sub-plan → 1~3 requirement），本文件不一次性拆碎。下表为拆分占位。

| 里程碑 | 阶段内容 | 未来 sub-plan 文档（占位） | 预计 requirement | 状态 |
|--------|----------|----------------------------|------------------|------|
| M0 | 记忆接线 + 编排层基座 | [SEAGULL_CP_M0_MEMORY_WIRING_PLAN](./SEAGULL_CP_M0_MEMORY_WIRING_PLAN.md) | 1 | approved（sub-plan 已落盘，1 req） |
| M1 | 外部 Mem0 接入 | [SEAGULL_CP_M1_MEM0_INTEGRATION_PLAN](./SEAGULL_CP_M1_MEM0_INTEGRATION_PLAN.md) | 1 | approved（sub-plan 已落盘，1 req） |
| M2 | Connector SPI + LLM Proxy | [SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN](./SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md) | 3 | approved（sub-plan 已落盘，3 req） |
| M3 | SDK 事件上报 | [SEAGULL_CP_M3_EVENT_INGESTION_PLAN](./SEAGULL_CP_M3_EVENT_INGESTION_PLAN.md) | 2 | done（sub-plan 已落盘，2 req 均 done） |
| M4 | 工作队列 + 评价/Skill 闭环 | [SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN](./SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md) | 3 | done（sub-plan 已落盘，3 req 均 done） |
| M4 | 外部 agent 领取/拉起（Rock 重规划） | [SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](./SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md) | 3 | in-progress（先 Rock 本地闭环） |
| M4 | 外部 agent 领取/拉起（旧，已回退） | [SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN](./SEAGULL_CP_M4_LAUNCH_TASK_ACQUISITION_PLAN.md) | 3 | revoked（方向调整为本地 ConnectorClient(Rock) + 认领模型 D-033，3 req 已回退） |
| M5 | 岗位交接 + 人才市场预留 | [SEAGULL_CP_M5_HANDOVER_PLAN](./SEAGULL_CP_M5_HANDOVER_PLAN.md) | 2 | done（sub-plan 已落盘，2 req 均 done） |

**首个可开工**：M0（1–2 人日，风险最低、价值最大）——sub-plan 已落盘为 [`SEAGULL_CP_M0_MEMORY_WIRING_PLAN`](./SEAGULL_CP_M0_MEMORY_WIRING_PLAN.md)，并拆 1 个 requirement：[`AGENT_MEMO_REQ-001_MEMORY_WIRING_BASE`](../requirement/AGENT_MEMO_REQ-001_MEMORY_WIRING_BASE.md)，**已完成**。

**当前里程碑**：M5（岗位交接 + 人才市场预留）——已拆 1 个 sub-plan、2 个 requirement 并**全部交付**（roadmap M0–M5 全部完成）。

> M4（工作队列 + 评价/Skill 闭环 + 外部 agent 领取/拉起）已拆 2 个 sub-plan、6 个 requirement。其中**工作队列 + 评价/Skill 闭环（A 轨）3 req 已交付；外部 agent 领取/拉起（B 轨）3 req 已回退**（方向调整为本地 ConnectorClient(Rock) + 认领模型 D-033）。

> M2（Connector SPI + LLM Proxy）已交付（commit `01469f5` + `1c3122d` + `0268fe5`，sub-plan 已落盘为 [`SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN`](./SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md)，3 个 requirement 均 done）。

> M1（外部 Mem0 接入 + 护栏 + 降级）已交付（commit `e4ecf36` + `1719fbc`，sub-plan 已落盘为 [`SEAGULL_CP_M1_MEM0_INTEGRATION_PLAN`](./SEAGULL_CP_M1_MEM0_INTEGRATION_PLAN.md)，requirement [`AGENT_MEMO_REQ-002_MEM0_INTEGRATION`](../requirement/AGENT_MEMO_REQ-002_MEM0_INTEGRATION.md)）。

## 6. 关键影响点

- **后端**（`apps/agents` + `apps/backend`）：Memory SPI/编排层、Connector SPI、Proxy 8 步流水线、事件上报、工作队列、常驻 `ConnectorDaemon`（wake/probe/sweepStalled）、claim 端点、harness 两层契约、HR 考核、交接。
- **API**：`/v1/chat/completions`、`/connectors/sessions/*`、`/connectors/sessions/:id/events`、`GET /connectors/sessions/:id/tasks`、`POST /connectors/sessions/:id/tasks/:taskId/claim` 等新对外端点。
- **数据库**：新增 `agent_memories`（编排元数据）、`AgentHandover`、工作队列 work item、额度快照缓存。
- **部署**：M1 起新增 Mem0 独立 Python 服务（+监控/升级债，已接受）；M4 新增常驻 daemon 进程 + 分布式 Worker（复用 Redis 队列）。
- **前端**：外部 agent 接入首跑体验、交接 UI、工作队列 UI、额度告警 UI、记忆浏览/审核 UI。
- **测试**：记忆验收 V1–V7 + Proxy 8 步断言 + claim 幂等/冲突/租约断言 + spawn 生命周期兜底断言 + 敌意 QA。
- **文档**：`docs/feature/` 各模块追溯表 + `docs/product/` 上游回链。

## 7. 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| M1 是单向门（Mem0→原生不可逆） | 召回/合规/成本验证失败则迁移重 | M1 落地前用自有真实 memo 做小规模 A/B（命中率 + run 成功率），失败回退原生、接口不变 |
| M2 单点故障（Proxy 是外部 agent 唯一 LLM 通路） | Proxy 挂 = 全部外部 agent 停摆 | M2 内同步定义降级/回退（外部 agent 改回 base_url 手动回滚）+ 可观测 |
| 记忆注入破坏 prefix cache | 成本上升 | 注入格式固定前缀 + 尾部动态，监控 `cacheReadTokens` 占比 |
| `role-tier.ts` → 新 4 级迁移 | 15+ 引用文件改动 | M0/M2 涉及职级的代码统一迁移，委托方向按 D-032 定案（向下逐级可越级） |
| 6 阶段跨模块依赖 | 阶段间耦合 | M0/M1（记忆轨）与 M2/M3（接入轨）可并行推进，但 M2 注入依赖 M1 |
| M4 领取/拉起层体量大（3 块子交付） | 单里程碑装不下、requirement 超 3 | 拆两个 sub-plan（工作队列+评价/Skill / 领取+拉起），各自独立验收 |
| session token 缺失（D-019 坑） | 形态 B 一次性任务无法额度/身份隔离 | 第一版接受「实习生共享 agent key」，P6 补 session token 隔离 |
| cli-headless 进程卡死/崩溃 | connector session 永远停在 in-progress | daemon 兜底 `finalize` + exit 映射 + 卡死探测（SIGTERM→SIGKILL），对齐 `agent-task.worker` |
| 分布式 daemon 调度复杂度 | spawn 节点选择、stdout 回传、daemon 重启恢复 | 复用 Redis 队列 + Worker + 会话所有权表恢复（对齐 openrig systemd restore） |

## 8. 跨切面约束（每个里程碑必须落实，不单独排期）

1. **可观测**（CRITICAL #5）：任何新对外通路（Proxy、事件上报、Mem0 adapter）上线即带指标 + 告警 + runbook，不允许"会坏但看不见"。
2. **测试**（S6）：关键路径必有断言——注入不破坏 prefix cache、scope 不泄漏、额度告警不误报；补敌意 QA（伪造 usage 刷爆、毒记忆、重复 complete）。
3. **命名收敛**（S5）：委托方向轴（旧代码 3 级）与能力轴（新 4 级）两套显式映射，禁止第三套词。

## 9. 备注

- 上游共识与 6 处 CRITICAL GAP 收口详见 [`docs/product/CEO_REVIEW.md`](../product/CEO_REVIEW.md)「裁决结果」与「遗留项最终裁决」两节。
- 已决策项：`D-031`（记忆真相源）、`D-032`（职级 + 委托方向）、`P-004`（scope 三级、plan/meeting 废弃）。
- 记忆技术稿 [`AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD`](../technical/AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD) 的 SPI 接口/护栏/降级/验收用例 V1–V7 仍有效（真相源方向已按 D-031 修订）。
- 本文件为顶层 roadmap，不承载单里程碑内的实现细节；细节下沉到各 sub-plan + requirement + technical 文档。
- 「外部 agent 拉起与任务获取」技术设计已并入 M4，见 [`EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD`](../technical/EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD)；其 §8 落地步骤 P0–P7 → M4「领取/拉起」sub-plan 的映射见 §5 拆解表。
