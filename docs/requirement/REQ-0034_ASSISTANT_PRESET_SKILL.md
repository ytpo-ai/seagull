# Requirement: REQ-0034_ASSISTANT_PRESET_SKILL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0034 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

专属助理需以 DSH agent loop 亲自引导新员工（安装工具、申请账号），区别于 thin-relay「只委派不思考」。需要独立的专属助理 preset/persona + 入职流程 skill。

### 2.2 目标

1. 专属助理 preset/persona：自己跑 loop + shell 工具，不委派 codex。
2. 入职流程 skill：检测 agent 工具 + 按官方文档 URL 安装缺失工具（当前范围）。
3. `rock-tool-inventory` 扩展「安装」动作（installDocUrl）。
4. 加 key 后 + 已有 key（onboarding 未完成）时自动打开专属助理会话。

### 2.3 验收条件

- [ ] 专属助理 preset 可启动，具备 shell 工具与「入职 skill」（经 LLM Proxy 注入）。
- [ ] 入职 skill 能检测已装工具、对缺失工具按官方文档发起安装（询问同意）。
- [ ] 安装过程在会话内可见（流式 + 结果）。
- [ ] 加 key 成功后自动进入专属助理会话；已有 key 且 `onboardingStatus ∈ {pending, in-progress}` 时启动即进入。
- [ ] LLM Proxy 能按 connector key + URL agent id 解析出 agent 并注入其绑定 skill。
- [ ] 相关单测通过；`build` 通过。

## 3. 技术方案摘要

- **入职 skill（Seagull）**：`docs/skill/rock-onboarding.md` 入库 `agent_skills`，绑定专属助理 `Agent.skills`；正文预设 codex/pi 官方安装文档 URL，agent 按文档安装。
- **LLM Proxy skill 注入**：`llm-proxy` 新增 bot 端点 `/v1/bots/{agentBotId}/chat/completions`；connector key 鉴权 → employeeId；URL 取 agentBotId → agent；ownership 校验（认领 / 专属助理）；注入该 agent 绑定 skill（专属助理常驻注入）。
- **自动打开会话**：`rock-onboarding` client 注入 `uiWorkspace`，`addKey` 成功后 `startSession(agentPreset: 'assistant')`；已有 key 时读 claims 返回的 `onboarding` 状态决定是否自动打开。
- **`rock-tool-inventory` 安装动作**：`ToolDescriptor` 加 `installDocUrl`，面板「未安装」行加「安装」动作。
- **`cloud-llm-adapter`**：Bearer 改 connector key，URL 带 agent id（经 `seagull-identity` 解析）。
- **专属助理 preset**：`rock-app/cordis.patch.yml` 补 `tool-bash` + `tool-ask-user`。

### 影响范围

- **Seagull 后端**：`docs/skill/`（新 skill）、skills 绑定、`llm-proxy`（bot 端点 + skill 注入 + ownership）、`seat-claim`（claims 返回 onboarding 状态）。
- **Rock 仓库**：`rock-tool-inventory`（installDocUrl）、`rock-onboarding`（自动打开）、`cloud-llm-adapter`（connector key + agent id）、`rock-app/cordis.patch.yml`（assistant preset 工具）。
- **数据库**：`agent_skills`（新 skill 记录）、`employee_onboarding`（读取，REQ-012 已建）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0034_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 风险：shell 安装工具需 sandbox/权限考量；「装 codex 无法委派 codex」需 DSH 自跑 shell。
