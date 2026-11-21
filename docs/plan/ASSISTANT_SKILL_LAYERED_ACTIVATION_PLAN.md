# Plan: ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-21 |

## 2. 背景

专属助理（`human-exclusive-assistant`，`assistant` preset）当前的 skill 能力是「单一 + 硬编码 + 内联」三态混杂：

- 唯一常驻 skill = 入职引导 `rock-onboarding-tool-install`，由 LLM Proxy 按角色常量 slug 注入（`llm-proxy.service.ts` `ONBOARDING_SKILL_SLUG`）。
- 检测 / 调试的方法知识内联在 Rock 侧 `rock-tool-inventory/detect.ts` 的 `detectPrompt` / `debugPrompt` / `serviceHint`，不是 skill。
- per-tool 协议 skill `rock-runner-dsh` / `rock-runner-opencode` 存在但**从未注入**（调试会话只拿到一行 `serviceHint`）。

目标：把专属助理升级为「配置驱动的分层 skill + 模型自主检索激活」——

- **默认激活**：由 Agent 配置决定（`defaultActiveSkillIds`），LLM Proxy 常驻注入全文。
- **动态检索**：其余 skill 不预注入全文，LLM 在接到任务时通过「skills 摘要数组 + skill 检索工具」自行检索并注入。

Seagull 标准任务本就直接绑定 skill（不需动态激活），且专属助理一般不承接标准任务，故本 plan **不涉及**「按任务标签自选」通道。

## 3. 目标

1. skill 分层：新增「工作指导」（默认激活）+「检测编排」+ 重构补齐 per-tool `rock-runner-*` + onboarding 结构化 todo list。
2. Agent 编辑页 skill 管理：绑定 skill + 标记「默认激活」，替代 LLM Proxy 硬编码 slug。
3. LLM Proxy 注入重构：默认激活 skill 全文常驻注入 + 绑定 skill 摘要数组（slug/name/description/tags，不放全文）。
4. skill 检索通道：Seagull 取 skill 全文端点 + Rock `tool-skill-get` 工具（范围 = 该 agent 绑定池）。
5. Rock 入口自然语言化：detect / debug / onboarding 去掉内联方法指令，只发自然语言任务 + 严格 JSON 契约，由 LLM 自检索执行；onboarding 渲染 todo checklist。

## 4. 执行步骤

1. [ ] 新增/重构 skill 文档：`rock-assistant-work-guidance`（含检索协议 + 场景→skill 提示规则）、`rock-tool-detect`（推荐工具 + 检测顺序）、`rock-runner-*`（拆检测段、补齐 codex/pi/claude-code、统一命名）、`rock-onboarding`（结构化 todo list）。
2. [ ] `Agent` 加 `defaultActiveSkillIds`；Agent 编辑页（`AgentDetail.tsx`）加 skill 管理区块（绑定 + 默认激活）。
3. [ ] LLM Proxy 删除硬编码 `rock-onboarding-tool-install` slug，改为注入「默认激活全文 + skills 摘要数组」。
4. [ ] Seagull 新增取 skill 全文端点（connector-key 鉴权 + 绑定池范围校验）；Rock 侧 `tool-skill-get` 工具挂 `assistant` preset。
5. [ ] `rock-tool-inventory` detect/debug、`rock-onboarding` 入口去内联方法指令 + `serviceHint`；`assistant` preset 加 todo 工具；onboarding todo → `todo_write` 渲染。
6. [ ] 单测 + `typecheck`/`lint`；更新 feature 追溯表 + dailylog。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0108 | 专属助理 skill 分层 + 默认激活管理 | [REQ-0108_ASSISTANT_SKILL_LAYERING](../requirement/REQ-0108_ASSISTANT_SKILL_LAYERING.md) | draft |
| REQ-0109 | skill 动态检索工具与端点 | [REQ-0109_SKILL_RETRIEVAL_TOOL](../requirement/REQ-0109_SKILL_RETRIEVAL_TOOL.md) | draft |
| REQ-0110 | Rock 入口自然语言化 + onboarding todo UI | [REQ-0110_ROCK_NATURAL_ENTRY_TODO](../requirement/REQ-0110_ROCK_NATURAL_ENTRY_TODO.md) | draft |

## 6. 关键影响点

- **Seagull 后端**：`docs/skill/`（新增/重构 skill）、`agent.schema` / `agent.service`（`defaultActiveSkillIds` + 更新接口）、`llm-proxy.service.ts`（注入重构 + 取 skill 端点）、`skills` 模块（按 slug 取全文 + 范围校验）。
- **Seagull 前端**：`pages/AgentDetail.tsx`（skill 管理区块：绑定 + 默认激活）。
- **Rock 仓库**：`packages/rock/rock-tool-inventory/`（detect/debug 去内联）、`packages/bundle/rock-app/cordis.patch.yml`（assistant preset 加 `tool-skill-get` / todo 工具）、`packages/rock/rock-onboarding/`（自然语言入口）。
- **数据库**：`agents` 集合加 `defaultActiveSkillIds`；`agent_skills` 新增/更新 skill 记录。

## 7. 风险与依赖

- **检索范围校验**：`tool-skill-get` 必须卡死在该 agent 绑定池内（`Agent.skills`），防越权取任意 skill。
- **上下文膨胀**：摘要数组只放 slug/name/description/tags，不放全文；全文仅在检索命中时按需注入。
- **检索命中兜底**：摘要描述要清晰，工作指导给显式「场景→skill」映射，避免 LLM 找不到或取错 skill。
- **JSON 契约不变**：检测/调试面板仍需严格 JSON 回填（`parseDetectStatuses` / `parseDebugResult`），自然语言化只去掉「方法指令」，保留「任务描述 + 输出契约」。

## 8. 备注

- 分支：Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库）。
- 状态：本 plan 仅落盘，开发暂不启动。
