# Rock Onboarding（Rock 入职流程）

> 定义 ConnectorClient（Rock，员工工作台）的**端到端入职流程**：把「添加 connector key → 设置全局 workspace → 新员工引导」三步串成一条无摩擦的新员工上手路径，直到专属助理完成入职引导（`onboardingStatus = done / skipped`）。
> 上游：产品决策 [D-035 / D-036](../product/DECISIONS.md) · 产品设计 [CONNECTOR_CLIENT_AND_GATEWAY](../product/CONNECTOR_CLIENT_AND_GATEWAY.md) · UI 规范 [docs/rules/UI.md](../rules/UI.md) · Rock 侧 UI 约定 [workspace/rock/docs/rules/UI.md](../../workspace/rock/docs/rules/UI.md)。
> 关联 Feature：[CONNECTOR](./CONNECTOR.md)。

---

## 1. 概述

### 1.1 目标

让新员工从「拿到 Seagull 账号」到「能承接第一个任务」，只需走完一条不中断、不静默、不迷路的路径：

1. **建立身份**：用个人 connector key 把 Rock 工作台绑定到 Seagull 的员工身份。
2. **确定工作目录**：初始化员工级「全局 workspace」，作为后续所有 Rock 任务的默认 cwd 与归档根。
3. **装好工具环境**：专属助理（DSH agent loop）引导检测 / 安装缺失的 agent 工具（codex / pi）。

### 1.2 入口 / 出口 / 状态机

| 项 | 定义 |
|----|------|
| **入口** | 员工首次启动 Rock（本地无 connector key），或本地已有 key 但 `onboardingStatus ∈ {pending, in-progress}` |
| **出口** | 专属助理完成引导，`onboardingStatus = done`；或员工主动跳过（`skipped`） |
| **状态机** | `pending`（开账号）→ `in-progress`（加 key 后进入引导）→ `done` / `skipped`（D-035.8） |

> 状态权威在 Seagull 侧 `employee_onboarding`，Rock 通过 `claims` 端点读取；`pending / in-progress` 才自动打开专属助理会话，`done / skipped` 不再打开。

### 1.3 设计原则（遵循 UI.md §0「同理心优先」）

先回答三个前置问题，再决定每一步的交互成本：

1. **场景需求**：新员工的三类需求——建立身份、确定工作目录、装工具环境。
2. **频率 × 优先级**：三者都是「一生一次」的低频需求，但**阻断后续一切任务**（高优先级）。
3. **摩擦匹配**：低频但重要 → **关键路径要清晰、不能藏太深、不能静默失败**；同时每一步能「默认 / 一键确认」的地方给足低摩擦。

四项自查（UI.md §0）贯穿全文：满足场景 / 容易阅读 / 方便操作 / 简单易用。

### 1.4 整体形态：分步向导 + 会话收尾

- **步骤 1（key）+ 步骤 2（workspace）**：二者都是「一次性决策、强聚焦、完成后即关闭」的表单，按 UI.md §3 用 **Dialog（分步向导，step 1/2）** 承载，不做零散弹窗、不挂抽屉。
- **步骤 3（新员工引导）**：不是表单，而是进入 **DSH 原生会话 UI**（收敛为「与专属助理的对话」，D-035.4），由专属助理的入职 skill 驱动引导动作。

```
首启（无 key）                      已有 key（onboarding 未完成）
      │                                    │
      ▼                                    │
  ┌─────────────┐                          │
  │ 步骤1 添加 key │◄──失败重填──────────────┤
  └──────┬──────┘                          │
         ▼                                 │
  ┌─────────────┐                          │
  │ 步骤2 workspace│                        │
  └──────┬──────┘                          │
         ▼                                 ▼
  ┌──────────────────────────────────────┐
  │ 步骤3 专属助理会话（onboarding skill） │
  └──────────────────────────────────────┘
```

---

## 2. 三步流程定义

### 步骤 1：添加 connector key

**目的**：用个人中心的 connector key 把 Rock 工作台绑定到 Seagull 员工身份。

**触发**：Rock 启动检测本地无 `.rock/connector-key.json` → 落地「添加 key」面板（UI.md §0：低频但重要 → 首启强制拦截，不可绕过）。

**交互设计**（UI.md §3 / §4 / §5）：

| 决策点 | 规范依据 | 落地 |
|--------|----------|------|
| 承载形态 | §3 一次性决策、强聚焦 → Dialog | 分步向导 step 1/2 |
| 字段 | §5.2「该填的选择器别手填」 | `Seagull base URL`（可预填默认 `http://localhost:3100`）+ `connector key`（粘贴框） |
| key 回显 | §5.1 不显示裸 id / 敏感值 | key 为 secret，粘贴后不回显全文，仅显示掩码（`sk-connector-***`） |
| 提交态 | §4.2、§5.3 | 提交按钮 `disabled` + 「连接中…」pending 文案，防重复提交 |
| 错误反馈 | §4.3、§5.3 | 校验失败 in-place 显示「Connector Key 无效」+ 可重试；不静默失败、不用 `alert` |
| 成功反馈 | §4.3 | 成功后不弹 alert，直接推进步骤 2 |
| 空/权限态 | §5.4 | 无 key 时展示明确引导文案，说明「key 来自个人中心」 |

**数据落地**：`POST /v1/connectors/clients/resolve` 校验 → 本地持久化 `.rock/connector-key.json`（`baseUrl` + `clientId` + `employeeId`）→ 通知 `seagull-identity` 重拉认领关系。

**对应需求**：REQ-0036（Rock 首次启动添加 key）· REQ-0028（Connector Key + 认领交互）。

---

### 步骤 2：设置全局 workspace

**目的**：初始化**员工级「全局 workspace」**——该员工所有 Rock 任务的默认 cwd 与归档根，一次性选定后全局复用。

**触发**：步骤 1 成功（key 已通过校验）→ 进入 workspace 选择步骤。

**交互设计**：

| 决策点 | 规范依据 | 落地 |
|--------|----------|------|
| 承载形态 | §3 一次性决策、强聚焦 → Dialog | 分步向导 step 2/2 |
| 路径选择 | §5.2「路径别让用户手填 id/路径」 | 用**目录选择器**（可编辑默认值），默认 `~/Documents/SeagullWorkspace`，不强制裸手填绝对路径 |
| 低摩擦 | §0 低频但重要 → 关键路径清晰 + 能默认给默认 | 默认值一键「确认」，用户无需改动即可通过；要改再打开选择器 |
| 副作用可见 | §4.3、§5.4 | 提交时展示将要创建的目录骨架（`tasks/` + `projects/`），成功后明确反馈，不静默 |
| 破坏性 | §4.1 | 本次仅初始化；后续「改路径 / 重建」属破坏性操作，需二次确认（后续设置页承载，非本向导内） |

**数据落地**：持久化 `.rock/workspace.json`（绝对路径）→ 初始化目录骨架 `tasks/` + `projects/`；后续 `syncProjects` 按云端项目列表同步 `projects/<projectId>/tasks/`。

> 「全局」= 员工级、全局共享：所有 Rock 任务的 cwd 与归档都从这一个根目录派生（`tasks/<taskId>.jsonl` 或 `projects/<projectId>/tasks/<taskId>.jsonl`），不是每任务各建一处。

**对应需求**：REQ-0072（Rock 本地工作空间）。

---

### 步骤 3：新员工引导（专属助理）

**目的**：由**专属助理**（复用 `human-exclusive-assistant`，executor 级）以可见的 LLM loop 引导新员工装好 agent 工具环境，完成入职。

**触发**：
- 步骤 2 完成后自动打开；或
- 本地已有 key 且 `onboardingStatus ∈ {pending, in-progress}` 时，启动即自动打开专属助理会话（D-035.8）。

**交互设计**：

| 决策点 | 规范依据 | 落地 |
|--------|----------|------|
| 承载形态 | §3 详情/长文 → 会话（独立目的地） | DSH 原生会话 UI，收敛为「与专属助理的对话」，非任意 agent 聊天（D-035.4） |
| 引导引擎 | FEATURE.md §3.3「代码路由、Skill 承载场景策略」 | 专属助理 preset（自跑 loop + `tool-bash` + `tool-ask-user`）+ 入职 skill `rock-onboarding-tool-install` |
| 引导动作 | §0 满足场景 + 简单易用 | skill 按序：检测 `codex` / `pi` → 汇总已装/未装 → **一次性征询同意** → 按官方文档 URL 安装缺失工具 → 逐工具回报 |
| 可见性 | §4.3 不静默 | 检测 / 安装 / 结果在会话内流式逐步可见；失败给原因 + 官方文档链接，不反复重试同一命令 |
| 跳过 | §0 摩擦匹配 | 员工可拒绝安装某工具（跳过该项继续），也可整体 `skipped`；一旦 `done / skipped` 不再自动打开 |

**数据落地**：`onboardingStatus` 流转 `in-progress → done / skipped`；安装动作经 `rock-tool-inventory`（`installDocUrl`）或 skill 驱动 shell 执行，结果经事件回流上报云端。

**对应需求**：REQ-0034（专属助理 preset + 入职 skill + 工具安装）· REQ-0035（Seagull 自动分配 + `onboardingStatus`）· REQ-0032 / REQ-0033（bot 管理统一清单 / 专属助理会话 UI）。

---

## 3. 需求追溯

| Plan | Requirement | Development | Fix |
|------|-------------|-------------|-----|
| [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) | [REQ-0032 bot 管理统一清单](../requirement/REQ-0032_BOT_MGMT_UNIFIED.md) | [开发记录](../development/REQ-0032_DEVELOPMENT.md) | — |
| | [REQ-0033 专属助理会话 UI](../requirement/REQ-0033_ASSISTANT_SESSION_UI.md) | — | — |
| | [REQ-0034 专属助理 preset + 入职 skill](../requirement/REQ-0034_ASSISTANT_PRESET_SKILL.md) | [开发记录](../development/REQ-0034_DEVELOPMENT.md) | — |
| | [REQ-0035 Seagull 自动分配 + onboardingStatus](../requirement/REQ-0035_SEAGULL_AUTO_ASSIGN.md) | [开发记录](../development/REQ-0035_DEVELOPMENT.md) | — |
| | [REQ-0036 Rock 首次启动添加 key](../requirement/REQ-0036_ROCK_ONBOARDING_KEY.md) | [开发记录](../development/REQ-0036_DEVELOPMENT.md) | — |
| [CONNECTOR_UI_KEY_AND_CLAIM_PLAN](../plan/CONNECTOR_UI_KEY_AND_CLAIM_PLAN.md) | [REQ-0028 Web UI：Connector Key + 认领交互](../requirement/REQ-0028_UI_KEY_AND_CLAIM.md) | — | — |
| [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) | [REQ-0072 Rock 本地工作空间](../requirement/REQ-0072_ROCK_WORKSPACE.md) | [开发记录](../development/REQ-0072_DEVELOPMENT.md) | — |
| [ROCK_ONBOARDING_WIZARD_PLAN](../plan/ROCK_ONBOARDING_WIZARD_PLAN.md) | [REQ-0075 Rock onboarding 分步向导收尾](../requirement/REQ-0075_ROCK_ONBOARDING_WIZARD.md) | [开发记录](../development/REQ-0075_DEVELOPMENT.md) | — |

> 需求状态、实现进度以各 requirement 文档为准，本表只做追溯索引。

---

## 4. UI 规范落地自查（UI.md §8）

定义与实现本流程时逐条自查：

- [ ] §0 三问已回答，体验通过四项自查（满足场景 / 易读 / 易操作 / 简单易用）。
- [ ] §3 形态：key + workspace 用 Dialog 分步向导；引导用 DSH 原生会话，未误用抽屉/独立页。
- [ ] §4.2 提交期间 `disabled` + pending 文案，防重复提交（步骤 1 的「连接」、步骤 2 的「确认」）。
- [ ] §4.3 错误反馈 in-place + 可重试，成功不依赖 `alert`，不用 `window.confirm`。
- [ ] §4.1 破坏性操作（改路径/重建）二次确认。
- [ ] §5.4 空态/加载态/错误态/权限态覆盖；无 key 时给引导而非白屏。
- [ ] §5.2 路径用目录选择器，不让员工裸手填绝对路径；key 敏感值掩码显示。
- [ ] §5.6 颜色走语义色 + `--dsw-*` token，明暗双主题可用（Rock 侧遵 `workspace/rock/docs/rules/UI.md`，复用 `ui-primitives`，禁裸 HTML）。

---

## 5. 相关文档

- 产品：[D-035 / D-036](../product/DECISIONS.md) · [CONNECTOR_CLIENT_AND_GATEWAY](../product/CONNECTOR_CLIENT_AND_GATEWAY.md)
- Feature：[CONNECTOR](./CONNECTOR.md)
- Skill：[rock-onboarding-tool-install](../skill/rock-onboarding-tool-install.md)
- 计划：[ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) · [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md)

## 6. 相关代码文件

- Rock（`workspace/rock`）：`packages/rock/rock-onboarding/`（key 向导 + 自动打开会话）· `packages/rock/rock-workspace/`（全局 workspace 服务）· `packages/rock/rock-tool-inventory/`（工具探测 + 安装）· `packages/rock/rock-bot-manager/`（bot 统一清单）· `packages/rock/cloud-llm-adapter/`（connector key + agent id 路由）· `packages/rock/seagull-identity/`（身份 / onboarding 状态）。
- Seagull 后端：`app/backend/apps/agents/src/modules/connectors/`（connector-gateway / llm-proxy / seat-claim）。
