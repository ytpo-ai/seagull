# 产品核心定位（POSITIONING）

> 状态：定位 / 目标用户 / 产品形态 / 团队设计 / 角色体系 已全部确认 ✅（CEO 评审已裁决收口，见 `CEO_REVIEW.md`）。
> 关联：`DECISIONS.md`（已决策）· `PENDING_DECISIONS.md`（待讨论）。

## 1. 一句话定位

> Seagull 是一个 **Agent 控制平面（Agent Control Plane）**：组织多个外部 Agent 工具（Pi / DeepSeek Harness / OpenCode / Codex / Kimi Work 等）**基于角色长期协作**，并在协作中沉淀**自我记忆与团队文化记忆**。Seagull 统一提供：**身份/角色注入、记忆整理、评价反馈、Skill 总结**，以及 **LLM 代理（渠道继承 + token 额度控制）**。

## 2. 产品边界

### 2.1 做（5 件事）

| # | 职责 | 说明 |
|---|---|---|
| 1 | 角色与身份体系 | 多 agent 基于角色分工，外部 agent「感知自己的角色」 |
| 2 | 记忆 | 自我记忆 + 团队文化记忆，按需植入 context |
| 3 | LLM 代理 | 渠道继承 + token 额度控制 + 记忆注入 |
| 4 | 评价反馈 + Skill 总结 | 事件回流 → 行为评价 → 反馈 → 提炼 skill |
| 5 | 组织协作 | 内建/外部 agent 基于角色的分工与协作 |

### 2.2 不做（3 条红线）

| # | 不做 | 理由 |
|---|---|---|
| 1 | 不自研「会思考的 agent」（推理循环/任务规划/自我进化） | 交给 Pi/Harness/OpenCode/Codex，避免重复造轮子 |
| 2 | 不做通用 LLM 网关（OpenRouter 式纯转发生意） | 只代理「Seagull 自己管理的 agent」的渠道 |
| 3 | 不替代外部 agent 的执行环境（IDE/沙箱/编辑器） | 各归各 |

### 2.3 核心原则：成本感知的模型路由（Cost-aware Model Routing）

> Seagull 中的 agent 根据**工作内容的复杂度**选择**性价比合理**的模型，而不是一味使用最好/最贵的模型。由 Seagull（通过 LLM Proxy + 渠道 + 模型注册表）统一执行「复杂度 → 模型档位」的路由，实现成本治理。

- 与 §2.1 的「LLM 代理」职责合流：**额度控制（管上限）+ 模型路由（管档位）** 是 LLM Proxy 的两个互补能力。
- 依赖现有的模型注册表（`agent_model_registry` 已有 `cost / capabilities / contextLength` 等字段）与渠道（Provider）体系。
- 具体「复杂度分级 → 模型档位」的映射规则，留待「改造细节点」阶段设计。

## 3. 核心价值主张

| 对比对象 | Seagull 的差异化 |
|---|---|
| 直接用 OpenCode / Codex | 它们是**无记忆**的单体 agent；Seagull 让 agent 有**身份、长期记忆、团队协作** |
| Mem0 / Letta | 它们是**纯记忆 API**；Seagull 以「角色 + 团队协作」为组织核心 |
| OpenRouter / LiteLLM | 它们是**纯转发**；Seagull 的 proxy 带**记忆注入 + 额度控制**，服务对象是受管 agent |
| Langfuse / AgentOps | 它们只**观测记录**；Seagull 是「观测 → 评价 → 反馈 → 记忆/skill 沉淀」的**闭环** |

## 4. 目标用户与产品形态

- **目标用户**：先小团队，后企业（分阶段）。
- **产品形态**：自托管（开源，沿用现状）。
- **远期愿景**：Agent 人才市场（类似 Grok bot market / GPT Store）——让 agent 可打包、可分享、可交易。当前阶段不作为主线范围，但架构上需预留「agent 可打包/可分发」的余地。

## 5. 产品组成（项目结构）

Seagull 由「**云端控制平面 + 本地 ConnectorClient**」两部分组成（详见 `CONNECTOR_CLIENT_AND_GATEWAY.md`）：

| 组成 | 代码位置 | 职责 |
|---|---|---|
| **Seagull 云端控制平面** | 根仓库（`app/backend` Nest monorepo + `app/frontend`） | agent/bot 注册、认领、记忆、LLM 代理、评价闭环 |
| **ConnectorClient（Rock，员工工作台）** | `workspace/rock/`（独立 git 仓库） | 本地承载认领的 agent bot、调度外部 agent 工具、事件回流云端、LLM 中转 |

**Rock 基于 DeepSeek Harness 二次开发**：`workspace/rock` 是 **DeepSeek Harness（DSH）的 fork**，在 DSH 本体之上新增两类包——
- `packages/rock/*`：`cloud-llm-adapter`、`rock-llm-relay`、`rock-bot-manager`、`seagull-identity`、`rock-onboarding`、`rock-observability` 等 Rock 专属插件；
- `packages/subagent/subagent-{codex,opencode,dsh-remote,dsh-sdk}`：外部执行器委托器。
