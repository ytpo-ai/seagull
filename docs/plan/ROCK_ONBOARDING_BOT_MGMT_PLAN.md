# Plan: ROCK_ONBOARDING_BOT_MGMT_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-15 |

## 2. 背景

产品侧已确认两条决策：

- **D-035 专属助理 + onboarding**：新员工开账号即分配专属助理（复用 `human-exclusive-assistant`），专属助理作为入职引导人，在 Rock 内以可见 LLM loop 引导安装工具/申请账号。
- **D-036 agent bot 管理统一**：Rock「Agent Bot 管理」面板升级为三来源统一清单（云端认领 / 本地自定义 / 专属助理）+ 权限矩阵。

同时固化 `workspace/rock/docs/rules/UI.md` 作为 UI 规范：本次所有 UI 改动复用 `ui-primitives` + `--dsw-*` token，禁裸 HTML。

## 3. 目标

1. bot 管理面板：三来源统一清单 + 来源列 + 权限矩阵 + 锁定扩展（绑定+删除）+ 工具已装/未装联动。
2. 恢复专属助理会话 UI（局部解禁 + 收敛为「与专属助理的对话」）。
3. 专属助理 preset + 入职流程 skill（检测 + 安装缺失工具）。
4. Seagull 侧：新增员工自动分配专属助理 + `onboardingStatus` 状态机。

## 4. 执行步骤

1. [ ] 阶段一 REQ-0032：bot 管理统一清单 + 权限矩阵 + 锁定 + 工具联动（纯 Rock，套 UI 规范）。
2. [ ] 阶段二 REQ-0033：恢复专属助理会话 UI。
3. [ ] 阶段二 REQ-0034：专属助理 preset + 入职流程 skill + 工具安装。
4. [ ] 阶段二 REQ-0035：Seagull 自动分配 + onboardingStatus + 触发。
5. [ ] 验证（测试 + build + 手动 boot 观察）+ 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0032 | bot 管理统一清单 + 权限矩阵 + 锁定 + 工具联动 | [REQ-0032_BOT_MGMT_UNIFIED](../requirement/REQ-0032_BOT_MGMT_UNIFIED.md) | done |
| REQ-0033 | 恢复专属助理会话 UI | [REQ-0033_ASSISTANT_SESSION_UI](../requirement/REQ-0033_ASSISTANT_SESSION_UI.md) | done |
| REQ-0034 | 专属助理 preset + 入职 skill + 工具安装 | [REQ-0034_ASSISTANT_PRESET_SKILL](../requirement/REQ-0034_ASSISTANT_PRESET_SKILL.md) | in-progress |
| REQ-0035 | Seagull 自动分配 + onboardingStatus | [REQ-0035_SEAGULL_AUTO_ASSIGN](../requirement/REQ-0035_SEAGULL_AUTO_ASSIGN.md) | done |
| REQ-0036 | Rock 首次启动添加 connector key | [REQ-0036_ROCK_ONBOARDING_KEY](../requirement/REQ-0036_ROCK_ONBOARDING_KEY.md) | done |

## 6. 关键影响点

- **Rock 仓库（`workspace/rock`）**：`rock-bot-manager`（统一清单/权限/锁定）、`rock-tool-inventory`（安装动作）、`rock-app/cordis.patch.yml`（会话 UI 解禁）、新增专属助理 preset/skill。
- **Seagull 后端**：`employee` 创建逻辑 + `onboardingStatus` + connector key 触发。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表 + 本 plan + 4 个 requirement。

## 7. 风险与依赖

- **会话 UI 解禁反噬**：恢复 `ui-chat`/`ui-conversation`/`ui-approval` 需逐行核对 cordis 依赖，避免重新暴露任意聊天（依赖 REQ-0029 禁用清单）。
- **专属助理自跑 loop vs thin-relay**：需独立 preset/persona；shell 安装工具需 sandbox/权限考量。
- **端到端依赖**：onboarding 需 REQ-0035（Seagull）先就绪。
- **UI 规范落地**：`docs/rules/UI.md` 为本次开发约束，复用 `ui-primitives`，不裸写 HTML。

## 8. 备注

- 分支：Rock 仓库沿用 `rock/connector-client`；文档改动在 Seagull 仓库。

## 9. REQ-0034 收尾方案（本 session，2026-11-16）

> REQ-0034 前一轮已落地「专属助理会话 UI（REQ-0033）+ `preset-assistant` persona 占位」，但「入职 skill + 工具安装 + 自动打开助理会话」未完成。本方案收尾该链路，并据设计确认把「skill 落 Seagull」「LLM Proxy 按 connector key + URL agent id 注入」纳入范围。

### 9.1 关键设计决策（已确认）

1. **入职 skill 放 Seagull，绑定给专属助理**：走 Seagull `agent_skills`（`docs/skill/*.md` → `/skills/docs/sync` → `Agent.skills`），不落 Rock 的 `skill-filesystem`。
2. **安装命令来源 = 官方文档 URL**：skill 正文预设 codex/pi 官方安装文档 URL，agent 按文档安装（不硬编码安装命令）。
3. **已有 key 时也要自动打开助理会话**：本次完成；用 Seagull `onboardingStatus`（`employee_onboarding`）作为唯一权威，`pending`/`in-progress` 才自动打开，`done`/`skipped` 不再打开。
4. **LLM Proxy 身份解析 = connector key + URL agent id**（否决 per-bot `sk-agent-` key）：connector key 鉴权 → employeeId；URL `/v1/bots/{agentBotId}` → agent；服务端 ownership 校验（认领 `assertClaimedBy` / 专属助理 `exclusiveAssistantAgentId`）；据此注入该 agent 的记忆 + 绑定 skill。`sk-agent-` key 保留给「外部 agent 直连 Seagull（不经 Rock）」。

### 9.2 执行步骤

| # | 步骤 | 仓库 | 交付物 |
|---|------|------|--------|
| A1 | 入职 skill 文档 + 同步 + 绑定助理 | Seagull | `docs/skill/rock-onboarding-tool-install.md`；绑定逻辑 |
| A2 | LLM Proxy bot 端点 + connector key 鉴权 + ownership + skill 注入 | Seagull | `llm-proxy.controller/service` 扩展 |
| A3 | claims 端点返回 onboarding 状态 | Seagull | `seat-claim.controller/service` 扩展 |
| B1 | `rock-tool-inventory` 安装动作（installDocUrl） | Rock | `rock-tool-inventory` 扩展 |
| B2 | 自动打开助理会话（加 key + 已有 key） | Rock | `rock-onboarding` 扩展 |
| B3 | `cloud-llm-adapter` 改 connector key + URL agent id | Rock | `cloud-llm-adapter` 扩展 |
| B4 | assistant preset 补 `tool-bash` + `tool-ask-user` | Rock | `rock-app/cordis.patch.yml` |
| C | 测试/构建/boot + 文档 + 提交 | 两者 | development + feature 追溯 + commit |

### 9.3 已知风险

- **助手会话 → agentBotId 桥接**：DSH 助理会话的 `sessionId` 是 DSH 会话 id，不等于 Seagull `agentBotId`（来自 `employee.exclusiveAssistantAgentId`）。B3 需要让 `cloud-llm-adapter` 拿到当前 agent 的 bot id（经 `seagull-identity` 的 assistants 解析），否则 URL 里放不进正确的 agent id。
- **connector key 泄漏面**：connector key 泄漏 = 该员工身份（受 ownership 校验 + URL agent id 约束）。
- **skill 注入命中前置**：需确认助理会话 LLM 确实走 `seagull-cloud`（`cloud-llm-adapter` 启用）；否则 A2 注入不生效。
