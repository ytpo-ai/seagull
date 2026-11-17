# 已决策文档（DECISIONS）

> 本文件记录产品重新定位过程中已确认的决策。每项含「结论 + 理由 + 影响 + 日期」。确认后即视为定案，后续 plan/requirement 以此为准。
> 关联：`PENDING_DECISIONS.md`（待讨论决策）。

---

## D-001 接入协议形态：双通道（LLM Proxy + SDK 事件上报）

- **结论**：采用「C 方案」双通道。
  1. **LLM Proxy 通道（兜底 + 管控）**：外部 agent 以 Seagull 作为 LLM Proxy，将 model 的 base_url 指向 Seagull。Seagull 借此**控制 agent 的日常 token 花销（额度限制）**、继承渠道、注入记忆、回收 usage。
  2. **SDK 事件上报通道（深度接入）**：外部 agent 通过 SDK 上报执行过程中的**全部细节事件**（上下文 / 工具调用 / usage 等），Seagull 用于记忆整理、评价反馈、Skill 总结。
- **理由**：proxy 覆盖所有 OpenAI-compatible 的 agent（零改造接入）；SDK 补齐 proxy 拿不到的「工具调用轨迹」等细节，形成记忆/评价/skill 全闭环。
- **影响**：需新增「LLM Proxy 对外端点 + 额度控制」与「SDK + 事件上报协议」两套能力（对应改造缺口 #1/#2）。
- **日期**：2026-11-13

## D-002 内建 runtime 去留：保留并降级为「内建 connector」

- **结论**：保留现有内建 runtime（执行能力不错），但**降级为 Seagull 自己的一个内建 connector**，与外部 agent 走同一套接入协议，不再作为唯一执行路径。
- **理由**：内建 runtime 已有成熟执行能力；降级为 connector 后，内建 agent 与外部 agent 心智统一，并可作为接入协议的参考实现。
- **影响**：需抽象统一 `AgentConnector` 接口，内建 runtime 作为其一个实现。
- **日期**：2026-11-13

## D-003 记忆注入落点：proxy 自动注入为主 + 主动拉取 API 兜底

- **结论**：记忆注入以「LLM Proxy 转发时自动注入」为主；同时保留「外部 agent 主动拉取记忆/角色上下文」的 API 作为兜底（供不支持 proxy 的 agent 使用）。
- **理由**：proxy 是唯一能保证「按需植入 context」不被外部 agent 遗忘的 choke point；主动拉取 API 覆盖非 proxy 场景。
- **影响**：记忆注入逻辑与 LLM Proxy 合流；需同时提供拉取式 API。
- **日期**：2026-11-13

## D-004 团队结构：隐式团队，跟着项目走

- **结论**：`全局 → 项目(Project) → Agent`，**不建显式 Team 实体**。全局 = 大团队（实例内所有 人+agent）；项目 = 子团队（project 下的 agent+人）。
- **理由**：自托管单租户 + 先小团队，无需额外团队层级；「团队文化记忆」落到「全局级（大团队）+ 项目级（子团队）」两级。
- **影响**：记忆 scope 用 `self / team(项目) / org(全局)` 三级承载（映射待最终确认，见 P-003）。
- **日期**：2026-11-13

## D-005 角色职级：4 级

- **结论**：职级分 4 级——高管 `core_kernel`（决策/审批，CEO/HR）、经理层 `manager`（规划/监督，产品经理/架构师）、执行层 `executor`（有长期记忆、无规划能力，工程师/设计师/测试/专属助理）、实习生 `intern`（无长期记忆、一次性任务）。
- **理由**：用「记忆 + 规划能力」两个维度区分职级，与「有长期记忆 / 无规划」的能力边界一致。
- **影响**：现有 roleCode 体系需增加「职级 tier」维度并完成映射（见 P-003）。
- **日期**：2026-11-13

## D-006 岗位交接：模型/角色变更触发，prompt/skill 升级不触发

- **结论**：agent 的 prompt/skill 升级 = 正常能力进化（不交接）；agent 的 **模型 或 角色 改变** = 岗位交接，由**新 agent 继承原 agent 的记忆/经验**。
- **理由**：能力进化与「身份变更」分离——记忆/经验是 agent 的「身份资产」，模型/角色变了等于换岗，需要继承。
- **影响**：记忆/经验需支持「跨 agent 继承」的交接机制。
- **日期**：2026-11-13

## D-007 角色职级映射：完整 roleCode → 4 级

- **结论**：`core_kernel` = `executive-lead`、`human-resources-manager`；`manager` = `product-manager`、`technical-architect`；`executor` = 其余全部（`fullstack-engineer`、`devops-engineer`、`data-analyst`、`human-exclusive-assistant`、`management-assistant`、`administrative-assistant`、`marketing-strategist`、`system-builtin-agent`、`meeting-assistant`，以及设计师、测试）；`intern` = 临时拉起的外部 agent 工具。
- **理由**：除「决策/审批」和「规划/监督」两类，其余默认执行层。
- **影响**：roleCode 体系需落地「职级 tier」字段。
- **日期**：2026-11-13

## D-008 实习生 = 临时拉起的外部 agent 工具

- **结论**：实习生 = **临时拉起一个外部 agent 工具跑一次性任务**（短生命周期、无长期记忆），不是 seagull 内建的独立角色。
- **理由**：一次性任务无需沉淀记忆，直接临时执行成本最低。
- **影响**：实习生对应「外部工具临时拉起」这一接入形态。
- **日期**：2026-11-13

## D-009 外部 agent 工具「以 seagull 角色执行」+ 职级↔模型档位

- **结论**：
  1. 外部 agent 工具（Pi/OpenCode/Codex）是执行引擎，**以某个 seagull agent 的角色执行**，继承该角色的身份/模型渠道/记忆/skill。
  2. 经理层「规划」由外部工具**以架构师等经理层角色执行**，并配置**相对高级的模型**；执行层配置常规模型，即「职级 → 模型档位」联动。
- **理由**：seagull 不实现规划引擎，只定义「谁来规划」的角色 + 注入相应档位的模型；规划/开发/验收（plan-development-review）分开由不同角色执行。
- **影响**：接入协议需支持「以角色执行」；LLM Proxy 的模型路由与职级联动。
- **日期**：2026-11-13

## D-010 记忆落地策略：不自研，先接外部记忆系统为主

- **结论**：当前**不自研**强大记忆系统（可用性/成熟度/评估能力不足）；以**接入外部成熟记忆系统**为主力满足「存储 + 检索」需求，Seagull 只负责「编排/路由/注入/评价回流」。
- **理由**：先借外部成熟方案（Mem0 / memos / Graphiti / MemOS 等），避免过早自研一套做不好的记忆系统。
- **影响**：暂缓自建 `agent_memories` 真相源（原设计稿 D1 方向翻转）；需落地 Memory SPI + 外部 provider adapter。
- **日期**：2026-11-13

## D-011 上下文注入：7 层 builder 插件化/可配置

- **结论**：现有 7 层 context builder 改为**可插拔、可配置**的上下文组装管线；每层可启用/禁用/排序/传参，按 `agent.config` 灵活配置，支持新增自定义层。
- **理由**：不同角色/场景需要不同的上下文组装，硬编码 7 层无法满足差异化需求。
- **影响**：`ContextAssemblerService` 重构为插件化管线。
- **日期**：2026-11-13

## D-012 记忆编排层元数据：MongoDB 唯一真相源，记忆内容在外部系统

- **结论**：MongoDB 作为**记忆编排层元数据**的唯一真相源——只存「记忆引用 ID + scope + 评价分数 + 继承关系 + provenance」，**不存记忆内容**；记忆内容（存储 + 检索）在外部记忆系统。
- **理由**：外部系统承载「存 + 检索」，Mongo 承载「管理面」（评价回流 / 岗位交接 / scope 隔离），让 Seagull 独有能力可落地，又不违背「不自研记忆系统」。
- **影响**：需新增记忆引用元数据集合；外部系统需提供稳定记忆 ID 以建立引用；外部系统故障时需降级处理。
- **日期**：2026-11-13

## D-013 外部记忆系统接入：第一版 Mem0 主力 + memos 可选，独立 Python 服务

- **结论**：
  1. 第一版仅接入 **Mem0**（主力），跑通「编排层 → Memory SPI → adapter → 注入 → 评价回流」全链路后再上 memos（第二，专供专属助理 verbatim）。
  2. 部署形态：**独立 Python 服务**（Mem0 自托管 API），Seagull 通过 **HTTP** 调用。
- **理由**：Mem0 写成本低（1 次 LLM/条）、成熟、HTTP/MCP 友好、自带 `agent_id/run_id` filter 可映射 scope；先单点验证可行性，避免多系统并行复杂度。
- **影响**：需部署 Mem0 自托管服务；新增 Nest.js HTTP adapter（`MemoryProvider`）。
- **日期**：2026-11-13

## D-014 身份内核分级注入

- **结论**：身份内核（core）**分级注入**——高管 / 经理 / 专属助理**常驻**（身份内核 + 决策偏好/风格）；执行层**按需轻量**（只注入 Self-State 三元组：我是谁 / 我在做什么 / 我欠谁什么）；实习生不注入。
- **理由**：决策类角色需要稳定身份内核，执行类角色只需知道自己是谁 + 当前任务，避免浪费 token。
- **影响**：core 层渲染分两档；与预算裁剪（BudgetTrimmer）配合。
- **日期**：2026-11-13

## D-015 记忆 scope 读取权限（专属助理隔离）

- **结论**：高管读 `org` 全量；经理读 `team + self`；执行层读 `self + team`；专属助理读 `self` 为主；**专属助理记忆隔离（仅本人 + HR 可读）**；实习生无。
- **理由**：隐私隔离——个人助理的记忆含用户偏好/语气，不能暴露给其他 agent。
- **影响**：MemoryRouter 的 scope 过滤需加权限校验；HR 作为特例可读专属助理记忆。
- **日期**：2026-11-13

## D-016 上下文注入由「场景」决定，非 agent 自身配置

- **结论**：上下文注入的层集合由**场景（scenario）**决定（如一对一聊天不需要 collaboration 上下文），**不是 agent 自身配置**；在 **agent start 前**通过「启动配置」指定这次启用/放弃哪些注入层，可覆盖场景默认。
- **理由**：同一 agent 在不同场景需要不同上下文（聊天 / 会议 / 计划 / 协作），注入应随场景走，而非 agent 固定。
- **影响**：解析优先级改为「启动配置 → 场景默认 → 全局默认」，`agent.config` 不参与上下文层选择。
- **日期**：2026-11-13

## D-017 上下文管线粒度：整层可插拔

- **结论**：粒度只到「整层」——每层可启用/禁用/排序；**不做层内参数化**。
- **理由**：层内参数（如 memory 的 topK/budget/scope）由各自子系统（记忆编排层）负责，与上下文管线解耦。
- **影响**：`ContextBlockBuilder` 接口保持简单（id + meta + build），无需层内参数透传。
- **日期**：2026-11-13

## D-018 接入协议传输形态：HTTP REST + SSE 底座 + 薄 TS SDK

- **结论**：以 **HTTP REST + SSE** 为底座（任何语言可接入），上层再包一层薄 **TS SDK** 提升 DX；MCP 仅作补充（不为主通道）。
- **理由**：HTTP 通用覆盖 Pi/Kimi 等非 TS 工具；SDK 提升 TS 工具接入体验。
- **影响**：`AgentConnector` 接口传输无关（内部走进程内、外部走 HTTP）。
- **日期**：2026-11-13

## D-019 LLM Proxy 鉴权：每个 agent 一个长期 API Key

- **结论**：每个 seagull agent 一个**长期 API Key**；外部工具在 `api_key` 填入该 key，Seagull 据此解析出 agentId 完成鉴权。
- **理由**：最直接映射 agent 身份；第一版够用；后续再补「session token」做会话级额度隔离（承载实习生临时拉起）。
- **影响**：agent 需生成/管理 API Key（加密存储）；与既有 Project API Key 分层（项目级 vs agent 级）。
- **日期**：2026-11-13

## D-020 SDK 事件上报：HTTP POST + 四类事件

- **结论**：事件上报用 **HTTP POST**（批量）；实时进度流复用现有 WS/SSE。事件分四类：`session.*`（生命周期）/ `llm.*`（请求、usage、路由）/ `tool.*`（工具调用）/ `step.*`（步骤里程碑）。
- **理由**：覆盖「上下文 / 工具调用 / usage / 执行轨迹」全量细节，供记忆整理、评价反馈、skill 总结使用。
- **影响**：定义统一事件 schema + 幂等键。
- **日期**：2026-11-13

## D-021 额度控制规则：成本 $ 为主 + 双周期 + 只告警不阻断

- **结论**：额度挂载 per agent；**每日 + 每月**双周期；单位以**成本 $ 为主**（token 作参考显示）；超限**只告警不阻断**（软约束）。
- **理由**：成本治理目标是钱，模型价差大；第一版先告警观察数据，不强约束。
- **影响**：需实现额度统计 + 超限告警；后续可演进为硬阻断 / 软降级。
- **日期**：2026-11-13

## D-022 模型路由档位表：3 档 + tier/scenario 静态映射 + 允许覆盖

- **结论**：档位 3 档（`high` / `medium` / `low`）；路由 = **职级(tier) 定默认档 + 场景(scenario) 微调**（静态映射，第一版）；LLM 动态判定复杂度留后续演进；外部工具显式指定 `model` 时**允许覆盖、但仍受额度约束**。
- **理由**：tier+scenario 静态映射简单可预期；覆盖机制保留灵活性。
- **影响**：需落地「档位表」配置（agent 每档映射模型）+ 路由解析 + 覆盖规则。
- **日期**：2026-11-13

## D-023 记忆注入位置：system message 前缀

- **结论**：记忆注入在转发前，把「身份内核 + 记忆命中块」作为**固定前缀**拼到 **system message 最前面**（cache-friendly）。
- **理由**：保持 prefix cache 命中（静态优先、格式固定）。
- **影响**：Proxy 流水线第 5 步实现细节。
- **日期**：2026-11-13

## D-024 评价反馈：人类+HR 双主体、3 维评分、第一版反馈两路

- **结论**：
  1. 评分主体：人类验收打分 + HR 周期性自动考核**两者都要**，第一版先做 HR 自动考核（数据已回流，无需额外交互）。
  2. 评分维度 3 维：**完成质量**（outcome）+ **成本效率**（档位/成本合理性）+ **时间效率**（duration）。
  3. 反馈三路第一版只做两路：**① agent 改进（模型配置建议）+ ② 记忆权重**；③ skill 权重待 skill 总结落地后再连。
- **理由**：HR 自动考核无需额外交互、可先行；反馈先聚焦「改配置 + 调记忆」这两个最高频改进点。
- **影响**：复用 `agent_run_scores` / `usage` / `action-logs`；新增 HR 考核任务 + 记忆权重回流。
- **日期**：2026-11-13

## D-025 Skill 总结：markdown 形态、HR 周期提炼、市场检测留远期

- **结论**：
  1. skill 形态：prompt 片段 + 工具调用序列 + 规则（复用 `docs/skill/*.md` markdown 体系）。
  2. 提炼触发：HR 周期扫描**成功轨迹** → 总结 skill + 人工标记补充。
  3. 市场 skill 检测第一版不做（人才市场远期），但 skill 结构预留「可打包/可分发」余地。
- **理由**：复用现有 skill 体系避免重建；HR 提炼与考核职责合一；市场检测依赖人才市场，先不展开。
- **影响**：需重建 skill 生命周期（候选→审核→激活→废弃）+ 从执行轨迹提炼 skill 的能力。
- **日期**：2026-11-13

## D-026 岗位交接：继承记忆引用、人触发、原 agent 归档

- **结论**：
  1. 交接「记忆/经验」= **记忆引用 + 评价元数据**（轻量，指向外部系统记忆内容，不搬数据）。
  2. 触发：**人在产品 UI 明确发起交接行为**（有明确交接入口）；HR 协助执行继承动作 + 生成交接记录。
  3. 原 agent **归档**（记忆冻结、标记 superseded，不再活跃）。
- **理由**：记忆内容在外部系统（Mem0），交接只需换归属/继承引用；「换岗」语义——旧身份归档、新身份继承；人在 UI 明确触发，避免系统误判。
- **影响**：需实现交接流程（触发→继承→归档）+ 交接记录 + UI 交接入口。
- **日期**：2026-11-13

## D-027 团队文化记忆分两层：静态规范 + 动态记忆

- **结论**：团队文化记忆 = **静态文化规范**（协作规范 / 决策规则 / 验收标准，相对稳定、人人常驻注入，类似团队宪法）+ **动态文化记忆**（决议 / 教训，按需检索、演化）。
- **理由**：借鉴 openrig 的 `CULTURE.md`——静态规范承载「团队怎么协作」，动态记忆承载「团队沉淀了什么」。
- **影响**：记忆 scope=org/team 需区分「规范层（常驻注入）」与「记忆层（检索）」。
- **日期**：2026-11-13

## D-028 完成 = 被验收人接受

- **结论**：任务/需求的「完成」状态 = **命名的验收人（人 / 测试 / HR）接受**，而非 agent 自报完成（借鉴 openrig `rig proof`「done means accepted」）。
- **理由**：防止 agent 自报完成但质量不达标；与 plan-dev-review 的 review 步骤一致。
- **影响**：任务状态机增加「验收人接受」节点。
- **日期**：2026-11-13

## D-029 人机协作入口面向团队

- **结论**：人机协作入口**面向团队**（project 的人类员工皆可参与提交需求 / 验收 / 打分），非单一 lead；与 openrig 的「lead operator」不同。
- **理由**：自托管 + 小团队定位；协作是人 + agent 混合，人类员工都可参与。
- **影响**：需求/任务提交与验收的权限按 project 成员设计。
- **日期**：2026-11-13

## D-030 工作队列（Work Queue）：一个队列、需求/任务两种条目

- **结论**：新增「**工作队列（Work Queue）**」承载多 agent 协作的「义务」传递（不做 orchestration）。**一个队列、两种条目类型**：需求（requirement，待规划）+ 任务（task，可执行），1 个需求经规划拆解为 1..N 个任务（父子关系）。条目具备 owner / 历史 / handoff / wake，完成 = 验收人接受（D-028）。
- **理由**：借鉴 openrig「消息与工作分离」——消息只告知，队列条目才产生义务；需求→任务对应 plan-dev-review 协作流。
- **影响**：新增工作队列模块（替代已删的 orchestration，但定位为「义务传递」而非「编排引擎」）。
- **日期**：2026-11-13

---

## D-031 记忆真相源最终裁决（CEO 评审 CRITICAL GAP #1 收口）

- **结论**：记忆**内容**的唯一真相源 = 外部成熟产品（第一版 **Mem0**）；**自研记忆存储/检索不做**，Seagull 只做编排层（路由 / 注入 / 评价回流 / 岗位交接）。MongoDB 是**编排层元数据**的唯一真相源，只存「记忆引用 ID + scope + 评价分数 + 继承关系 + provenance + 审核态(status)」，**不存记忆内容**。
- **理由**：用户明确否决「自研为主要路径」，对自研的成本评估与技术可靠性存疑，优先成熟外部记忆产品。本裁决正式推翻技术稿 `AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD` §0.1/§0.2-D1「Mongo 为内容唯一真相源、外部仅派生索引」的方向（该稿已标注废弃）。
- **影响**：
  1. `MEMORY.md` 与 `AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD` 的方向冲突消除，统一为「外部内容真相源 + Mongo 编排元数据」。
  2. 技术稿的 3 条安全护栏（防投毒 G-5 / 审核态 promote / provenance 溯源）**不丢弃**，上移到 Seagull 编排层（Mongo 元数据）强制执行——Mem0 只负责存/检索内容。
  3. 必须定义 Mem0 recall 失败降级：超时则只注入「身份内核」+ 标注 `memory_degraded` + 告警，**不静默丢失身份**（身份内核在 Seagull 侧持久化，不依赖 Mem0 检索）。
- **日期**：2026-11-13

## D-032 职级体系最终裁决（CEO 评审 CRITICAL GAP #2 收口）

- **结论**：**4 级能力模型**（`core_kernel` / `manager` / `executor` / `intern`，按「记忆 + 规划能力」两维度）为**产品唯一真相**。现有 `role-tier.ts` 的 3 级（`leadership` / `operations` / `temporary`）是**旧代码实现，待迁移退役**，不是产品的职级定义。
- **理由**：用户明确「role-tier.ts 是旧的代码实现，我们规划的是新的能力」。产品向前看，以新能力模型为准。
- **影响**：
  1. 归属以 D-005/D-007 为准：HR = `core_kernel`（最高），专属助理 = `executor`（与旧代码相反）。
  2. **委托方向定案**：上级对下级逐级委派，且**可越级**——`core_kernel` 可委派 `manager` / `executor` / `intern`；`manager` 可委派 `executor` / `intern`；`executor` 可委派 `intern`；同级不互派。旧 `role-tier.ts` 的 `leadership>operations>temporary` 作废，实现阶段按此规则迁移。
- **日期**：2026-11-13

## D-033 agent bot 认领模型（Claim Model）

- **结论**：Seagull 注册的 agent bot 是**无执行能力的虚拟席位**，由团队内人类员工**认领（claim）**后上岗执行。认领关系遵循四条规则：
  1. **排他性**：一个 agent bot **不能被多个员工同时认领**（任务归属必须唯一）。
  2. **生命周期**：员工离线**不解除认领关系**（离线 ≠ 离职，任务等员工回来继续）。
  3. **稳定性**：agent bot **长期绑定固定员工**（认领稳定，换人需显式交接）。
  4. **工具独占性**：每个 agent bot **独立会话**（不与其他 bot 共享同一工具会话）。
- **理由**：agent bot 是「谁该做」的身份，不是「怎么做」的执行器；执行能力来自员工认领后绑定的本地工具（Codex/Pi/DSH）。排他保证「分配给 bot 的任务 ⟺ 分配给认领员工」这一等价关系成立；离线不解除 + 长期绑定避免任务执行中途换人导致上下文断裂；独立会话保证不同 bot 的执行上下文隔离。
- **影响**：
  1. 云端需维护「bot ↔ 员工」认领关系，认领是**排他的原子操作**（需冲突仲裁）。
  2. 认领关系**持久化**，员工离线不自动释放；换人走显式交接（关联 D-006 岗位交接）。
  3. ConnectorClient 上每个 agent bot 对应**独立的本地工具会话**（如 DSH subagent 每 bot 独立子 agent）。
  4. 任务分配链固化：`任务 → owner=agentBotId → 查认领 → 员工 → ConnectorClient → 绑定工具 → 执行`。
- **日期**：2026-11-14

## D-034 LLM 链路经 Rock 中转（Relay），统一溯源与鉴权

- **结论**：外部工具（Codex/Pi/DSH）的 LLM 调用**不再直连** Seagull 云端 LLM Proxy，而是 `base_url → Rock 内网转发端点 → Seagull`。Rock 在转发时统一注入溯源（`agentBotId` / `employeeId` / `connectorClientId` / `relayed=true`），并统一持有云端 AgentApiKey。
- **理由**：
  1. **认领闭环**：直连时 AgentApiKey 只能解析到 `agentId`（bot），解析不出 `employeeId`（员工）；经 Rock 中转后，LLM 链路也能带认领信息，云端可强制「只有认领者能以该 bot 身份调 LLM」。
  2. **安全收敛**：AgentApiKey 不再暴露给每个本地工具，只由 Rock 统一持有。
  3. **统一治理**：LLM 链路的监控/限流/离线缓冲收敛到 Rock 一个点。
- **身份映射**：**每 bot 独立 base_url 路径** `/v1/bots/{agentBotId}/chat/completions`，由 Rock spawn 工具时按 bot 配置 base_url。
- **影响**：
  1. Rock 新增内网转发端点（`rock-llm-relay`），多一跳 + Rock 单点（127.0.0.1 回环，延迟可忽略）。
  2. Seagull 云端 `/v1/chat/completions` 需接受并记录溯源 header。
  3. 外部工具保持「零改造」（仅改 base_url），但 `wire_api` 需为 `chat`（`/chat/completions`）。
- **日期**：2026-11-14

## D-035 专属助理与入职引导（onboarding）

- **结论**：
  1. 专属助理复用既有 `human-exclusive-assistant` 角色（executor 级），继承 D-014（常驻身份内核）、D-015（记忆隔离，仅本人+HR）。
  2. **分配模型**：系统在 Seagull 新增员工时，按默认配置生成专属助理 Bot 并绑定给该员工；**不支持手动认领**（区别于 D-033 认领模型）。
  3. **运行形态**：专属助理常驻 Rock、默认在 DSH 上运行；onboarding 完成前锁定 DSH 绑定，完成后员工可改绑其他 agent 工具，改绑后 Rock 不再承担专属助理职能。
  4. **执行过程 UI**：基于 DSH 原生会话 UI 微调，收敛为「与专属助理的对话」（非任意 agent 聊天）。
  5. **执行引擎**：由「入职流程 skill」驱动；当前范围 = 检测 agent 工具 + 安装缺失工具。
  6. **默认工具清单**：codex + pi（可配置默认模板，管理员可改）。
  7. **同意粒度**：安装前一次性确认，逐工具检测/安装结果在会话内逐步可见。
  8. **状态机**：Seagull 侧 `employee.onboardingStatus`：`pending`（开账号）→ `in-progress`（加 connector key 后进入引导）→ `done` / `skipped`。
- **理由**：
  1. 专属助理是「新员工入职引导人」，需要可见的 LLM loop 来执行安装工具、申请账号等引导动作；REQ-0029「Rock 去掉对话/loop」的取舍需局部回退。
  2. 复用 `human-exclusive-assistant` 而非新造角色，避免角色体系膨胀，并自动获得既有记忆隔离规则。
  3. 系统自动分配（而非员工认领）保证「开账号即有人引导」，员工零操作；与 D-033「员工主动认领」是两种不同分配语义。
- **影响**：
  1. 恢复会话 UI：REQ-0029 禁用的 `ui-chat`/`ui-conversation`/`ui-approval` 需局部解禁，收敛为专属助理会话。
  2. 新增专属助理 preset/persona（自己跑 loop + shell 工具 + 入职 skill），区别于 thin-relay「只委派不思考」。
  3. `rock-tool-inventory` 从「只读探测」扩展出「安装」动作（或由 skill 驱动 shell 安装）。
  4. Seagull 需支持「新增员工时自动生成 + 绑定专属助理 Bot」与 `employee.onboardingStatus` 字段。
- **日期**：2026-11-15

## D-036 agent bot 管理：统一清单 + 权限矩阵

- **结论**：
  1. Rock「Agent Bot 管理」面板升级为**统一清单**，合并 3 种 bot 来源（云端认领 / 本地自定义 / 专属助理），以「来源」列区分。
  2. **权限矩阵**：
     | 来源 | 可见 | 删除 | 改绑定 | 改 LLM/字段 |
     |---|---|---|---|---|
     | 云端认领 bot | ✅ | ❌（认领云端定） | ✅（本地绑定） | ❌ |
     | 专属助理 | ✅ | ❌ | ✅（onboarding 后） | ❌ |
     | 本地自定义 bot | ✅ | ✅ | ✅ | ✅ |
  3. **绑定语义**：单选（对齐 D-033「每 bot 独立会话」）。
  4. **工具清单**：绑定下拉列「全部支持类型 + 标注已安装/未安装」，未安装可选但提示（或跳 onboarding 安装），联动「工具识别」面板探测结果。
  5. **锁定规则**：bot 有活跃任务时锁定「绑定」并禁止删除；LLM 字段不锁。
  6. 本地自定义 bot 保持轻量（`id/name/llm/tool`），不引入 `roleCode`（roleCode 是云端 bot 属性）。
- **理由**：
  1. 员工需在一个面板看到「我到底有哪些 bot」，避免三种来源散落不可见。
  2. 权限按来源收敛：云端/专属助理的删除与字段由云端唯一权威，本地 bot 本地全权。
  3. 锁定「绑定 + 删除」防止执行中 bot 被改绑/删除断链。
- **影响**：
  1. `rock-bot-manager` 面板从「仅本地 bot」扩展为「三来源统一清单 + 来源列 + 分来源权限」。
  2. 引入「来源」维度与「已安装/未安装」探测联动（接 `rock-tool-inventory`）。
  3. 锁定从「仅绑定」扩展为「绑定 + 删除」。
- **日期**：2026-11-15

## D-037 员工层级与 agent bot 职级分离（两套体系）

- **结论**：
  1. 人类员工层级与 agent bot 能力职级是**两套独立体系**，不得共用一套枚举。
  2. 员工层级 = `admin（管理员）/ employee（普通员工）` **2 级**。
  3. agent bot 职级 = `core_kernel / manager / executor / intern` **4 级**（D-005/D-007/D-032）。
  4. `EmployeeRole`（founder/co_founder/ceo/cto/manager/senior/junior/intern）不重要，废弃；`InvitationRole` 同步为 `admin/employee` 2 级。
- **理由**：员工是「人」，只需区分管理员与普通员工；agent bot 是「席位」，需要 4 级能力模型（记忆 + 规划能力两维度）。两者语义不同，代码里混用同一套 `leadership/operations/temporary` 是错误的。
- **影响**：
  1. `EmployeeTier` / `InvitationRole` 迁到 2 级 `admin/employee`。
  2. `AgentTier` 迁到 4 级 `core_kernel/manager/executor/intern`。
  3. `EmployeeRole` 废弃（前端 EmployeeManagement 的 `ROLE_TIER_MAP` 等随之清理）。
- **日期**：2026-11-15

## D-038 基础模块确定性事实确认

- **结论**（详见 `ENUMS_AND_STATES.md` 第一部分）：
  1. `EmployeeStatus` = `active/probation/terminated/on_leave/suspended`（5 态，确认）。
  2. `InvitationStatus` = `pending/accepted/expired/cancelled`（4 态，确认）。
  3. `project status` = `active（活跃）/ archived（归档）`（2 态，**代码待实现**）。
  4. API Key 计划从系统删除（原本用于配置 agent bot 渠道时填 key，现已在渠道上直配，意义不大），不纳入产品定义。
  5. `evaluation actor` = `human / hr-bot`（确认 D-024「人类 + HR 双主体」）。
- **日期**：2026-11-15
