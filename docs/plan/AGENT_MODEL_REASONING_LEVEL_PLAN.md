# Plan: AGENT_MODEL_REASONING_LEVEL_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0302 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-be296251-5596-448d-84cb-19c1831b1b4c |
| 状态 | in-progress |
| 优先级 | medium |
| 创建日期 | 2026-12-17 |
| 最后更新 | 2026-12-20 |

## 2. 背景

bot 的模型当前没有「推理等级」可配项：bot 编辑 UI 的「模型设置」tab 只整包选模型，`agent.model.reasoning.effort`（`none/minimal/low/medium/high/xhigh`）虽在 Schema 里存在，但 UI 不暴露；rock 端 `rock-tasks` 启动 bot 时 `agentOptions` 不传 `reasoningEffort`，`cloud-llm-adapter` 也不透传，云端 llm-proxy 透传路径不应用推理等级。结果：bot 实际跑起来时推理档位由上游模型自身默认决定（DSH 侧 DeepSeek 默认 `max`），无法在 bot 层指定、也无法在执行器层覆盖。

## 3. 目标

1. bot 编辑详情「模型设置」tab 可给模型选一个「默认推理等级」（复用 `reasoning.effort`，档位 `none/minimal/low/medium/high/xhigh`，含「跟随模型」选项）。
2. rock 执行器读取 bot 默认等级，透传到云端 llm-proxy 应用到上游；执行器（DSH 模型选择器）可再选等级覆盖 bot 默认。

## 4. 执行步骤

1. [ ] seagull 前端：`EditAgentModal` 模型 tab 增「默认推理等级」选择器，写入 `agent.model.reasoning`。
2. [ ] seagull 后端：认领下发 `BotModelInfo` 增 `reasoning`；llm-proxy 透传路径把 `reasoning_effort` 应用到上游。
3. [ ] rock：`seagull-identity` 读取默认等级 → `rock-tasks` 塞进 `agentOptions.reasoningEffort` → `cloud-llm-adapter` 声明档位并透传 `reasoning_effort`。
4. [ ] 端到端验证：bot 默认等级生效；执行器改等级可覆盖；「跟随模型」/未开 reasoning 时不传等级回落到上游默认。

## 5. 文件级实施指导

| 文件（修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/components/agents/EditAgentModal.tsx` | 模型设置 tab 增「默认推理等级」下拉（`''`=跟随模型 + 6 档）；保存时写 `model.reasoning` | `reasoningEffort` 状态：`'' \| 'none' \| 'minimal' \| 'low' \| 'medium' \| 'high' \| 'xhigh'`；保存 `{ enabled: !!effort, effort }`，空则透传 `selectedModel.reasoning` | 选 high 保存后详情/列表能读回 high；选「跟随模型」不变 |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.ts` | `BotModelInfo` 增 `reasoning?: AIModel['reasoning']`；`toModelInfo()` 透出 `model.reasoning` | claim 返回 `model.reasoning = { enabled, effort?, verbosity? }` | 认领接口返回带 reasoning |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | 透传路径读 `body.reasoning_effort`，按协议转上游 reasoning 字段后删除该扩展字段 | 入站 `reasoning_effort: string`；chat-completions → `reasoning:{enabled:true,effort,verbosity:'medium'}`；responses → `reasoning:{effort}`；anthropic 留白（见风险） | 传 `reasoning_effort=high` 时上游收到 effort=high |
| `rock/packages/rock/seagull-identity/src/types.ts` | `BotModelInfo` 增 `reasoning?: { enabled:boolean; effort?:string; verbosity?:string }` | 与云端 claim 字段对齐 | 类型编译通过 |
| `rock/packages/rock/seagull-identity/src/service.ts` | 新增 `reasoningOf(agentBotId): { enabled:boolean; effort?:string } \| undefined`（claimed bot 从 `ref.model.reasoning` 读；local bot 从 `llm.reasoning` 读） | 返回 `{ enabled, effort }` | 认领 bot 有 reasoning 时能读到 |
| `rock/packages/rock/rock-tasks/src/index.ts` | `launchSession` 读 `reasoningOf(botId)`，`enabled` 时设 `agentOptions.reasoningEffort = effort` | `AgentOptions.reasoningEffort` | 启动时 agentOptions 带 reasoningEffort |
| `rock/packages/rock/cloud-llm-adapter/src/adapter.ts` | `listModels`/`resolveModel` 声明 `reasoning: { efforts:[...6档], defaultEffort }`；`buildChatBody`/`buildResponsesBody`/`buildAnthropicBody` 透传 `options.reasoningEffort` 为 `reasoning_effort` | 声明 6 档 effort；请求体带 `reasoning_effort` | 执行器模型选择器显示 6 档；请求带 reasoning_effort |

### 5.1 REQ-0250 Bot 详情页展示默认推理等级（enhance）

> enhance 记录：2026-12-20 / B0005（产品技术Leader）/ dsh / session-30edd44a-c161-4159-bfa8-476d06d25e4d。
> 背景：编辑弹窗已能设置「默认推理等级」，但 bot 详情页「基础信息 → 模型」区块未展示该档位；本项仅补只读展示，不新建 plan。

| 文件（修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/components/agent-detail/BasicInfoTab.tsx` | 「模型」Section 的 `<dl>` 中新增 `<Field label="推理等级">`；取值与 `EditAgentModal` 初始化逻辑保持一致 | `label = agent.model?.reasoning?.enabled && agent.model?.reasoning?.effort ? agent.model.reasoning.effort : '跟随模型'`；档位枚举复用 `AIModel['reasoning']['effort']`（`none/minimal/low/medium/high/xhigh`） | 设置 high 后详情页显示 high；未启用/无 effort 时显示「跟随模型」；无后端/API/DB/执行器改动 |

### 5.2 REQ-0251 Bot 推理等级 4 档收敛（enhance）

> enhance 记录：2026-12-21 / B0008（全栈开发-Van@dev）/ dsh / session-12038eb8-e77a-4258-9836-4d531bf19778。
> 背景：REQ-0243 的「默认推理等级」下拉暴露 6 档（`none/minimal/low/medium/high/xhigh`）；产品收敛为 4 档（`low/medium/high/xhigh`），去掉 `none/minimal`，「跟随模型」保留。范围仅 seagull 前端 bot 推理等级入口；模型管理页 `Models.tsx` 的 Reasoning Effort 与后端/rock 透传保持 6 档不变。

| 文件（修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/types/index.ts` | `AIModel['reasoning']['effort']` 类型从 6 档收敛为 4 档 | `effort?: 'low' \| 'medium' \| 'high' \| 'xhigh'` | 类型编译通过；无残留 6 档 effort 字面量 |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | `REASONING_EFFORTS` 收敛为 4 档；下拉渲染跟随数组，无需改 JSX | `REASONING_EFFORTS = ['low','medium','high','xhigh'] as const` | 下拉仅「跟随模型」+ low/medium/high/xhigh |
| `app/frontend/src/components/agent-detail/BasicInfoTab.tsx` | 详情页展示归一：effort 非 4 档（none/minimal 等历史值）显示「跟随模型」 | `label = effort && ['low','medium','high','xhigh'].includes(effort) ? effort : '跟随模型'` | 历史 none/minimal 显示「跟随模型」；4 档正常显示 |
| `app/frontend/src/components/agents/agent-json.ts` | JSON 导入校验 effort 白名单收敛为 4 档（none/minimal 不写入 effort） | 白名单 `['low','medium','high','xhigh']` | 导入含 none/minimal 的 JSON 时 effort 被归一为空（跟随模型） |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0243 | seagull 云端 bot 默认推理等级（前端 UI + claim 下发 + llm-proxy 应用） | [链接](../requirement/REQ-0243_AGENT_MODEL_REASONING_LEVEL.md) | draft |
| REQ-0244 | rock 执行器推理等级透传与覆盖（seagull-identity + rock-tasks + cloud-llm-adapter） | [链接](../requirement/REQ-0244_EXECUTOR_REASONING_RELAY.md) | draft |
| REQ-0250 | bot 详情页「基础信息 → 模型」只读展示默认推理等级（enhance） | [链接](../requirement/REQ-0250_BOT_DETAIL_REASONING_EFFORT_DISPLAY.md) | draft |
| REQ-0251 | bot 默认推理等级收敛为 4 档（去 none/minimal，保留跟随模型）（enhance） | [链接](../requirement/REQ-0251_REASONING_EFFORT_FOUR_LEVEL.md) | draft |

## 7. 关键影响点

- **前端**：`EditAgentModal`（bot 编辑模型 tab + 4 档收敛）、`agent-detail/BasicInfoTab.tsx`（详情页展示归一）、`types/index.ts`（effort 类型收敛）、`agents/agent-json.ts`（白名单收敛）。
- **后端**：`seat-claim.service`（claim 下发）、`llm-proxy.service`（透传应用）。
- **rock**：`seagull-identity`、`rock-tasks`、`cloud-llm-adapter`。
- **API**：`/v1/connectors/claims` 返回体 `model.reasoning` 新增字段（向后兼容，缺省不变）。
- **数据库**：无需迁移（复用 `agent.model.reasoning` 既有字段）。

## 8. 风险与依赖

- 跨「seagull 云端 + rock」两仓库，需分别提交（rock 为独立 git 仓库）。
- `reasoning_effort` 属 seagull 自定义透传字段，需在 llm-proxy 删除避免泄漏到上游。
- 上游各协议 reasoning 字段写法不同：chat-completions / responses 走 `reasoning.effort`；anthropic 原生走 `thinking.budget_tokens`（数值），与 effort 字符串无法无损映射，v1 仅覆盖 chat-completions / responses，anthropic 回落到上游默认并记录为已知限制。
- 执行器覆盖依赖 DSH 模型选择器对 `reasoningEffort` 的原生覆盖能力（已具备）。

## 9. 备注

- 「覆盖」语义：bot 默认等级通过 `agentOptions.reasoningEffort` 作为种子值；执行器模型选择器改选等级即覆盖该种子值，与 DSH 现有 session 模型选择行为一致。
