# Seagull 重定位 CEO 评审报告（HOLD SCOPE）

> 评审模式：**HOLD SCOPE（保持范围）**
> 评审日期：2026-11-13
> 评审对象：`docs/product/` 全部 6 份文档 + 6 份关联技术设计稿 + 现有代码事实
> 性质：只审视、不改代码。本报告为评审结论，需用户逐条裁决未决项后方可进入下游 plan/requirement 拆分。

---

## 0. 前提挑战（这个产品到底是为了什么）

文档自答：**Seagull = Agent 控制平面**——组织外部 Agent 工具（Pi / DeepSeek Harness / OpenCode / Codex / Kimi Work）基于角色长期协作，并沉淀记忆、治理成本、闭环评价。真正被解决的问题是：外部 agent 各自无身份、无记忆、无协作、成本不可控。什么都不做的代价是 agent 各自为战、重复踩坑、无法沉淀团队级资产。

这份定位里藏着一个**代理问题（proxy problem）**：

> 文档把"agent 记不住"诊断为"缺一套先进记忆系统"（D-010 → 接外部 Mem0）。但技术侧文档自己挖出的证据（G0/G1）显示，真正的病根是"记忆已经在库里沉淀，但到 prompt 的最后一公里是断的"——`identityMemos` 每轮查库却无 builder 消费、`memoSnapshot` 只写不读、检索用整段文本当正则导致召回≈0。修这个只要 1–2 人日、零新基础设施，却可能比换 Mem0 收益大一个数量级。

---

## 0F. 复杂度与最小改动检查（先于 11 节）

**复杂度检查**：本计划横跨 6 个新子系统（Connector SPI、LLM Proxy 对外、记忆编排层、工作队列、评价/Skill、岗位交接）+ 1 个外部服务（Mem0 Python），远超"8 文件 / 2 新服务"的警戒线。挑战：能否用更少活动件达成同一目标？

> 能，而且证据就在技术稿里。`docs/technical/AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD` 的结论是"P0+P1 约 20 人日、0 新增基础设施就能覆盖 90% 场景"，而产品层 D-013 选了"+1 个 Mem0 Python 服务、外部依赖、且丢掉审计/防投毒"的路线。这是整个计划里最大的一处"活动件多却反而更差"的取舍。

**最小改动**：技术稿 §12「如果只做一件事」——接通 G0（identity 记忆到 prompt 的最后 1 公里）+ 修 G1（检索召回≈0），1–2 人日，零新基础设施，直接兑现"身份固定"的核心价值。这应当排在 Connector SPI / LLM Proxy / 记忆重做之前。

**既有不变量**：`app/backend/src/shared/role-tier.ts` 已实现 3 级职级 + 委托方向约束（`leadership>operations>temporary`），这是一条既有不变量。D-005/D-007 提出的 4 级新模型必须显式决定"替换它"还是"扩展它"，而不是并行再建一套（当前就是并行，见 CRITICAL-2）。

---

## Section 1 — 架构审视

### 系统依赖图（现状 → 提案）

```
外部 Agent 工具 (Pi / OpenCode / Codex / Kimi Work)
   │ ① POST /connectors/sessions    绑定角色
   │ ② GET  /connectors/sessions/:id/context   主动拉取上下文(兜底)
   │ ④ POST /connectors/sessions/:id/events    事件上报(幂等)
   │ ③ POST /v1/chat/completions (Bearer agent-key)  零改造走 LLM
   ▼
┌─ LLM Proxy（8 步：鉴权→渠道→额度→【记忆注入】→模型路由→转发→usage 回收）─┐
│   记忆注入 ◄── 记忆编排层(Memory SPI)                                    │
│                 ├─ Mongo 元数据(引用/scope/评价/provenance)  ← 产品层: 只存引用
│                 └─ 外部 Mem0（记忆内容真相源）               ← 产品层 D-013
│                 ├─ ⚠ 技术稿: Mongo agent_memories 才是唯一真相源  ← 冲突!
│   转发上游 ◄── Provider/渠道 (ProxyService + 3 adapter)               │
└──────────────────────────────────────────────────────────────────────┘
   │ usage / events
   ▼
action-logs / agent_messages ──► 评价(HR 自动考核) ──► 记忆权重 / 模型建议
                              ──► Skill 总结(HR 周期) ──► skill 生命周期
工作队列(需求→任务, 完成=验收人接受)   岗位交接(记忆引用继承 + 归档)
```

### 发现

- **CRITICAL GAP（架构级）**：记忆真相源方向相反。产品层 D-010/D-012/D-013（外部 Mem0 为真相源）与 `AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD` §0.1/§0.2-D1（Mongo 为真相源、外部仅派生索引）是同一份架构的两个相反版本，而 `MEMORY.md` 同时引用两者。下游 plan/requirement 无法据此开工。
- **CRITICAL GAP（单点故障）**：LLM Proxy 一旦上线，就是所有外部 agent 的唯一 LLM 通路（choke point）。Proxy 挂 = 全部外部 agent 停摆。文档只写了"复用现有 ProxyService 转发"，没有写 Proxy 自身的可用性/降级/回退路径（外部 agent 能否在 Proxy 故障时直连上游？）。
- **WARNING**：记忆注入被放在 Proxy 第 5 步的同步关键路径上——外部 Mem0 的每一次 recall 延迟都会叠加到每一次 chat 调用的 p99 上。技术稿的原生方案（进程内 <50ms）没有这个问题；产品层 Mem0 方案有。
- **OK**：成本感知路由的依赖是真实的——`model-registry.schema.ts` 确有 `cost / capabilities / contextLength / reasoning` 字段，`POSITIONING.md` §2.3 的"复用现有模型注册表"成立，是好的 0B 复用。

---

## Section 2 — 错误与救援地图

### 关键路径错误表

| 代码路径 | 可能出错 | 异常类别 | 是否救援 | 救援动作 | 用户/agent 所见 |
|---|---|---|---|---|---|
| Proxy ①鉴权 | agent-key 失效/被 revoke | AuthError | 部分 | 401（但无告警） | agent 调用失败，无人知 |
| Proxy ③渠道解析 | Provider apiKey 解密失败 | ConfigError | ❌ | 无 | 500 静默 |
| Proxy ④额度校验 | 日/月快照缺失 | DataError | 部分 | 放行（warn） | 无感 |
| Proxy ⑤记忆注入 | Mem0 recall 超时/宕机 | UpstreamTimeout | ❌ 未指定 | — | 注入空记忆 or 整次失败？文档没说 |
| Proxy ⑥模型路由 | 档位未配置/渠道不支持该档模型 | ConfigError | 部分 | 自动分档兜底 | 可能选到贵模型 |
| Proxy ⑦转发上游 | 上游 429/超时 | RateLimit/Timeout | 部分 | 复用 ProxyService（未见退避说明） | 报错给 agent |
| ④事件上报 | 外部 agent 崩溃未上报 | EventLoss | ❌ | 无 | 记忆/评价缺数据 |
| 工作队列 | owner 忙/宕机，条目无人领 | Stall | ❌ 未指定 | 无超时/重派 | 任务卡死 |
| 岗位交接 | Mem0 引用 ID 失效 | DataError | ❌ | 无 | 交接后检索不到记忆 |
| HR 考核 | run_scores 缺失 | DataError | 部分 | 复用已有 | 评分缺失 |

> **CRITICAL GAP**："Proxy 第 5 步记忆注入时外部 Mem0 失败"没有被救援。这是唯一一处"故障会静默改变 agent 行为"的路径——注入空记忆，agent 会在毫不知情的情况下丢失全部身份/记忆，还自以为正常执行。技术稿 §7.3 有完整的降级方案（800ms 超时 → native 兜底 → `memory_degraded` 事件），但产品层的外部-first 路线没有继承这套降级。这正是"自研 vs 外部"矛盾在错误处理上的具体后果。

---

## Section 3 — 安全与威胁模型

| 威胁 | 可能性 | 影响 | 是否缓解 |
|---|---|---|---|
| 记忆投毒（agent 写入虚假事实 → 注入其他 agent 的 system 前缀） | 高 | 高 | ⚠️ 技术稿有 G-5（只能写 candidate + team 需审核），产品层 Mem0-first 路线丢失了这套护栏（Mem0 无审核态，技术稿 §7.2 明确警告） |
| Agent API Key 泄露 → LLM 成本 DoS | 中 | 高 | 部分（加密存储 + revoke，但无过期/轮换策略、无额度硬阻断，D-021 首版只告警） |
| 事件上报伪造（外部工具恶意/被黑上报假 usage/假 tool.call） | 中 | 中 | 部分（eventId 幂等去重，但无事件来源校验/签名） |
| scope 越权读取（专属助理记忆泄漏，D-015） | 中 | 高 | ⚠️ 隔离由 Seagull 路由层执行，但记忆内容在外部 Mem0——若 Mem0 filter 配错即跨租户泄漏，技术稿 §7.2 已点名"scope 必须放 filters"但产品层未落成强制约束 |
| Prompt 注入（记忆块进 system prompt，含未清洗内容） | 中 | 高 | 部分（技术稿有"反幻觉声明"+ provenance，产品层未保留） |

> **CRITICAL GAP**：外部-first 的 D-013 把技术稿里最值钱的 3 条安全护栏（G-5 防投毒、审核态 promote、provenance 溯源）一起丢了，因为 Mem0 本身不提供这些。安全架构不是"记忆策略"的子项——它是独立决策，不能跟着"用不用 Mem0"一起翻。

---

## Section 4 — 数据流与交互边界

### 关键异步顺序：`run.complete` vs 最后一批 `llm.usage` 事件

```
外部 agent: ... llm.usage(最后1条) ──► run.complete
Seagull:    落 action-logs          触发记忆整理 + 评价
```
**WARNING**：若 `run.complete` 比最后一条 `llm.usage` 先到（乱序/网络重排），触发评价时该次 run 的成本数据尚未落库 → 评价的 costEfficiency 维度失真。事件协议定义了幂等键，但没定义"complete 前的冲刷屏障（flush barrier）"。

### 交互边界缺口

- **重复 createSession**：无幂等 → 同一 agent 可能开多个 session，额度/记忆错挂。未处理。
- **工作队列双领/重复验收**：owner + acceptedBy 定义了字段，但"两个执行者同时领取同一任务""验收人重复 accept"的竞态未定义。
- **交接时原 agent 仍在跑任务**：D-026 说"人触发交接 + 原 agent 归档"，但正在执行中的任务/未完成义务怎么办未定义（技术稿 §7 工作队列也标"待细化"）。

---

## Section 5 — 代码质量审视

- **CRITICAL GAP（重复/冲突行为）**：职级体系两套并存。既有 `role-tier.ts`（`leadership/operations/temporary`，含 `canDelegateAcrossTier` 委托方向）与 D-005/D-007 的 `core_kernel/manager/executor/intern` 是同一概念的两种命名 + 两种映射，且 HR、专属助理的归属正好相反。这不是"长得像"，是"同一不变量被第二份代码重定义"。
- **WARNING（命名漂移）**：产品文档用 `core_kernel/manager/executor/intern`，代码用 `leadership/operations/temporary`，前端正在改成英文导航——三层三套词汇，新人会疯。
- **OK（复用良好）**：成本路由复用 `agent_model_registry.cost/capabilities`；记忆注入复用现有 7 层 `context-assembler`；额度复用 `agent_messages` 的 usage 聚合——这几处 0B 阶梯走得对。
- **WARNING（过度工程风险）**：D-017 把上下文管线粒度定为"整层可插拔、不做层内参数化"，但同时 D-016 又引入"场景 + 启动配置"两级覆盖——管线本身的复杂度是否值得，在"接通 G0 就能兑现价值"的当下，值得再压一压。

---

## Section 6 — 测试审视

- **OK**：记忆技术稿有 7 条验收用例（V1–V7，含幂等/冲突/降级/投毒），质量高，是本次评审里测试意识最强的部分。
- **WARNING**：其余 5 份技术稿几乎没有对应测试用例。尤其 LLM Proxy 8 步流水线（鉴权/额度/注入/路由/usage 回收）是外部 agent 的关键路径，却没有一条"注入不破坏 prefix cache""scope 不泄漏""额度告警不误报"的断言。
- **周五凌晨 2 点测试**（未回答）：外部 agent 零改造接入后，你敢不敢保证"记忆注入不会让上游 prefix cache 失效、不会把 A 的记忆注入给 B"？当前没有测试能担保。
- **敌意 QA**（未回答）：伪造一条 `llm.usage` 把成本刷爆触发误告警；写一条毒记忆注入全 team；重复 `complete` 触发两次记忆整理。均无防护用例。

---

## Section 7 — 性能审视

- **CRITICAL GAP（关键路径延迟）**：Mem0 recall 在 Proxy 同步关键路径上，每次 chat 都多一次 HTTP 往返。原生方案在进程内（<50ms），Mem0 方案可能 10x 于它。这是外部-first 的隐藏成本，文档未量化。
- **WARNING（N+1 已确诊）**：技术稿 §1.2 G0 明确 `identityMemos` 每轮查库却无消费者——每轮多一次 Mongo 往返，纯浪费。
- **WARNING（额度查询）**：每次请求查日/月成本快照，若无缓存，高并发下是每请求 1–2 次 DB 查询。文档未说明快照缓存策略。

---

## Section 8 — 可观测性与可调试性

- **OK**：记忆技术稿 §9 的指标（hitRate / degrade.count / citedRate）与降级事件，是"可运营"的标杆。
- **CRITICAL GAP**：LLM Proxy 与事件上报这两个新对外通路，没有任何观测设计——鉴权失败率、额度命中、路由结果（`llm.routed`）、上游错误、注入延迟、事件丢失率，全部无指标/告警/runbook。这是"新系统会坏但你看不见"的典型。
- **WARNING**：没有 Runbook——"Mem0 宕机""上游 429""额度超限""检测到记忆投毒"各自该做什么，一处都没写。

---

## Section 9 — 部署与发布审视

- **WARNING**：D-013 引入 Mem0 独立 Python 服务，直接违背技术稿"0 新增基础设施"。每多一个 Python 服务，部署/监控/升级都多一份债。
- **WARNING（迁移）**：职级 3 级 → 4 级（D-005/D-007）涉及存量 agent 的 role 数据迁移与"旧 `role-tier.ts` 委托方向"语义是否保留，未定义。
- **WARNING（重建 vs 迁移）**：刚删 orchestration（含 `orchestration_plans`），又提 Work Queue。存量 `orchestration_plans` 数据是否迁移/如何映射到 work item，未说明。
- **OK（可回滚性）**：LLM Proxy 本身高度可逆——外部 agent 把 `base_url` 改回原上游即可回滚。但记忆"外部 Mem0 → 原生"不可逆（数据在 Mem0，得反向迁回）。

---

## Section 10 — 长期演进审视

- **CRITICAL GAP（可逆性评分）**：记忆策略是单向门——D-013 选了 Mem0，若验证下来召回/合规/成本不行，把记忆从 Mem0 迁回原生是重活。反方向（先原生、再按需外接）才是低风险路径。1–5 可逆性评分：2。
- **WARNING（路径依赖）**：D-013 "先单点验证 Mem0"看似保守，实则锁定了记忆的检索语义与数据归属，与远期"agent 可打包/可分发"的人才市场愿景之间没有桥（打包一个 agent 时，它在 Mem0 里的记忆怎么跟着走？）。
- **WARNING（知识集中度）**：文档写得细但自相矛盾（记忆方向、职级映射），新工程师按任一文档开工都会踩坑。

---

## Section 11 — 设计与 UX 审视

- **WARNING**：`Layout.tsx` 的未提交改动已经在改 IA（英文导航、HR 分组、新增"数据状态"、移除 LifeScript），但产品文档完全没有描述这套 IA 的最终形态，也没有"外部 agent 接入"的首跑体验设计——这是 D-001"零改造接入"的最关键 UX 时刻（一个人怎么把 OpenCode 连进 Seagull？），文档里一行都没有。
- **WARNING**：工作队列、岗位交接、额度告警三个新功能无 UX 流程，但岗位交接明确要求"人在 UI 发起"（D-026）——没有 UI 设计，这个决策无法落地。
- **OK**：交互状态覆盖（加载/空/错误/成功/部分）在技术稿里零提及，但记忆检索的"降级/空结果"有语义（反幻觉声明），勉强可算半覆盖。

---

# 评审报告汇总

| 项 | 结果 |
|---|---|
| 模式 | HOLD SCOPE（保持范围） |
| 范围 | 30 条决策（D-001~D-030）+ 6 份技术稿 + 现有代码事实 |
| 各节发现数 | S1:4 · S2:6 · S3:5 · S4:3 · S5:4 · S6:3 · S7:3 · S8:2 · S9:4 · S10:3 · S11:3 |
| 错误/救援表 | 10 行 |
| 失败模式 | 10 种，其中 2 种未救援（记忆注入 Mem0 失败、工作队列 owner 停滞） |
| CRITICAL GAP | 6 处 |
| 未决决策 | 3 条 |

## 6 处 CRITICAL GAP（按优先级）

1. **记忆真相源方向相反**：产品层 D-010/012/013（外部 Mem0 为主） ↔ 技术稿（Mongo 为真相源、外部仅派生索引），两稿互相引用、都标"已确认"。
2. **职级模型与已落地代码冲突**：D-005/D-007（4 级，HR=最高） ↔ `role-tier.ts`（3 级，HR=operations、专属助理=leadership），归属正好相反。
3. **Proxy 记忆注入时 Mem0 失败无救援**：会静默让 agent 丢失全部身份/记忆，是唯一"故障静默改变行为"的路径。
4. **外部-first 丢失安全护栏**：技术稿的 G-5 防投毒 / 审核态 / provenance，被"接 Mem0"一并丢弃。
5. **LLM Proxy 与事件通路零可观测性**：无指标/告警/runbook，新系统会坏但看不见。
6. **记忆策略是单向门**：外部 Mem0 → 原生不可逆，可逆性评分 2；且与"人才市场"愿景缺桥。

## 未决决策（需用户逐条拍板）

1. 记忆真相源：**A) 按技术稿改回"原生 Mongo 为真相源，Mem0 作 P3 派生索引"（推荐，少一个服务、多一套护栏、可逆）** / B) 按产品层维持"Mem0 主力"（需补齐降级 + 护栏 + 可观测，成本更高）。
2. 职级体系：**A) 以现有 `role-tier.ts` 为唯一真相源，把 D-005/D-007 的 4 级作为其语义重命名（推荐，先对账 HR/专属助理归属）** / B) 用 4 级替换现有 3 级（需明确迁移与委托方向语义）。
3. 是否先落地"接通 G0 + 修 G1"（1–2 人日）作为本次重定位的第一个 PR，再启动 Connector SPI / Proxy。

## 结论性 VERDICT

**需修改后再实施。** 收口：**BLOCKED** —— 阻塞条件：① 记忆真相源在文档层自相矛盾；② 职级模型与既有代码冲突。这两处不裁决，下游 plan/requirement 会照着相反的设计开工。除此之外，Connector SPI / LLM Proxy / 工作队列 / 评价闭环的主体设计是扎实的（成本路由的复用、记忆技术稿的测试与降级设计尤其好），一旦 6 处 CRITICAL 收敛，这是一份可实施的高质量计划。

---

**本次无持久经验需要额外沉淀**（矛盾已在报告中定位到具体文件/行）。

---

# 裁决结果（2026-11-13 定案）

> 用户逐条拍板后，本文档的未决项与 CRITICAL GAP 收口如下。裁决已落盘到对应产品/技术文档。

## 三条未决决策

| # | 决策 | 用户裁决 | 去向 |
|---|---|---|---|
| 1 | 记忆真相源 | **外部成熟产品（Mem0）为主，自研记忆存储/检索不做** | `DECISIONS.md` D-031 |
| 2 | 职级体系 | **4 级能力模型为产品真相，`role-tier.ts` 为旧实现待迁移** | `DECISIONS.md` D-032 |
| 3 | 是否先落地 G0+G1 | **暂不做开发，先收敛产品共识** | 本轮仅文档收敛，不进入 plan/requirement |

## 六处 CRITICAL GAP 收口

| # | GAP | 收口结论 |
|---|---|---|
| 1 | 记忆真相源方向相反 | ✅ 已按 D-031 统一为「外部 Mem0 内容真相源 + Mongo 编排元数据」；技术稿 §0.1/§0.2-D1 已标注废弃 |
| 2 | 职级模型与代码冲突 | ✅ 已按 D-032 定案：4 级为产品真相；委托方向约束列为下游 plan 待办 |
| 3 | Proxy 记忆注入 Mem0 失败无救援 | ✅ 裁决：降级不静默（超时→仅注入身份内核 + `memory_degraded` + 告警），落 `DECISIONS.md` D-031 · `MEMORY.md` §1 |
| 4 | 外部-first 丢失安全护栏 | ✅ 裁决：护栏上移 Seagull 编排层（不依赖 Mem0），落 `MEMORY.md` §1 |
| 5 | LLM Proxy 与事件通路零可观测 | ✅ 裁决：实施约束——补指标/告警/runbook（`llm.routed`、鉴权失败率、注入延迟、事件丢失率等），进入下游 plan |
| 6 | 记忆策略单向门 | ✅ 裁决：接受「外部为主」的方向成本；人才市场「记忆随 agent 走」的导出机制列为下游待办 |

## 关键 WARNING 收口摘要

- **S2 错误救援表 10 行**：逐行补救援动作（鉴权 revoke 告警 / 注入降级 / 事件重试幂等 / 队列 owner 停滞超时重派 / 交接引用失效校验），列为实施约束。
- **S3 安全**：Agent API Key 补过期/轮换 + 额度硬阻断演进；事件上报补来源校验。
- **S4 数据**：`run.complete` 前 flush barrier；`createSession` 幂等；队列双领/重复验收竞态。
- **S5 命名漂移**：收敛为「委托方向轴（旧代码）+ 能力轴（新 4 级）」两套显式映射，禁止第三套词。
- **S6 测试**：Proxy 8 步补「注入不破坏 prefix cache / scope 不泄漏 / 额度告警不误报」断言 + 敌意 QA 用例。
- **S7 性能**：N+1 待 G0/G1 接线时消除；额度快照缓存策略补定义。
- **S9 部署**：Mem0 服务债已随 D-031 接受；`orchestration_plans` → work item 映射补方案。
- **S11 设计**：补「外部 agent 接入首跑体验」/ 交接 UI / 工作队列 UI / 额度告警 UI；`Layout.tsx` 未提交改动与产品 IA 对齐。

> 以上 WARNING 均为**实施约束**，进入下游 plan/requirement 阶段落实，不在本轮产品共识阶段展开。

---

## 遗留项最终裁决（2026-11-13 第二次讨论）

### 产品决策（4 项，已拍板）

| # | 遗留项 | 裁决 | 去向 |
|---|---|---|---|
| A1 | 记忆 scope 的 `team` 粒度 | `team = 项目`；`plan/meeting` 是旧思路，**废弃**（scope 仅三级） | `PENDING_DECISIONS.md` P-004 · `MEMORY.md` §1 · `TEAM_AND_ROLE.md` §1 |
| A2 | 工作队列指派方式 | 领取(pull)为主 + 人/HR 强制指派 + 停滞超时自动重派 | `WORK_QUEUE.MD` §7 |
| A3 | 交接时在跑任务 | 冻结记忆/新任务；在跑任务继续或人显式转移，不系统强制转 | `AGENT_HANDOVER.MD` §3 · `TEAM_AND_ROLE.md` §5 |
| A4 | 委托方向 | 向下逐级委派，**可越级**：`core_kernel→manager→executor→intern`，同级不互派 | `DECISIONS.md` D-032 · `TEAM_AND_ROLE.md` §2 |

### 实施约束（6 项，已记录）

| # | 遗留项 | 裁决 |
|---|---|---|
| B1 | Mem0 降级时身份内核位置 | Seagull Mongo 持久化（编排层渲染缓存） |
| B2 | `run.complete` vs 末条 `llm.usage` 乱序 | 评价前 30s 冲刷窗口（延迟聚合） |
| B3 | `createSession` 幂等 | 客户端幂等键（或 connectorType+agentId+scenario 去重） |
| B4 | 事件上报来源校验 | 复用 Agent API Key Bearer 鉴权，第一版不另做 HMAC 签名 |
| B5 | 额度硬阻断演进 | v1 只告警 → 观察 1–2 周 → 软降级(强制 low 档) → 硬阻断(429) |
| B6 | 人才市场记忆随行 | 导出 = Mongo 元数据 + Mem0 内容快照，打包为自包含包 |
