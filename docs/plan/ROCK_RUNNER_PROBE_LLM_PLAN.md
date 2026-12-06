# Plan: ROCK_RUNNER_PROBE_LLM_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-19 |

## 2. 背景

Rock 已接入 DSH 与 OpenCode，`rock-tool-inventory`（执行器管理面板）当前对执行器（codex / pi / opencode / dsh / claude-code）的「探测」存在三处缺口：

1. **只查「是否安装」，不查「是否启动」**：`listTools()` 用 Node 直接 `execFile(cmd, ['--version'])`，仅返回 `installed` / `version`，无法判断执行器的长驻服务/daemon 是否在跑。
2. **探测不走专属助理 LLM**：直接宿主进程跑 `--version`，没有「助理推理 + 解释结果」的能力，也无法按需组合 `which`/`--version`/`pgrep`/`lsof`/端口探测等多命令。
3. **LLM 运行过程不可见**：无探测过程展示，用户看不到助理如何判断。

已存在可复用的专属助理 `assistant` preset（`rock-app/cordis.patch.yml`）：路由 `seagull-cloud` + `seagull-relay`，工具为 `tool-bash`（shell）+ `tool-ask-user`，persona 已要求「detect codex/pi…直接跑 shell 命令、不委派 subagent」；`session-controller/src/agent.ts` 已有 `ROCK_ASSISTANT_PRESET` 路由。`rock-tasks.launchSession` + `work-records.ts` 已有「拉起 agent 会话 + 记录 assistant.message / tool.call / tool.result」的成熟模式。

## 3. 目标

1. 探测同时覆盖「**是否安装**」与「**是否启动**」（启动 = 存在可用的长驻服务/daemon 或监听端口；无长驻形态的 CLI 标记 `installed`/未启动）。
2. 探测过程通过**专属助理 LLM**执行（拉起 `assistant` preset，跑 shell 命令并回结构化 JSON），而非宿主进程直接 `execFile`。
3. LLM 运行过程**显示在执行器管理面板**：内联流式转录（助理消息 + shell 工具调用）+「在会话中查看」跳转到专属助理会话看完整过程。
4. 面板 UI 遵循 `workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，禁裸 `<table>`，补 loading/empty/error/retry，文案 i18n）。

## 4. 执行步骤

1. [ ] REQ-0091：扩展 `ToolStatus`（`running` / `lastCheckedAt` / `detectedBy`）；新增专属助理探测服务 `detect()`（拉起 `assistant` preset）+ `detectState()`（过程 + 结果）+ 事件记录，暴露为 Remote；保留轻量 `--version` 快检作首屏预填。
2. [ ] REQ-0091：探测结果回写 `installedTools()`，供 `rock-bot-manager` 绑定选择器复用。
3. [ ] REQ-0092：执行器管理面板 UI 重构（去掉裸 `<table>`，用 `AnimatedRows`/`DisclosureRow` + `StateDot` + `Tag`/`Button`），补四态。
4. [ ] REQ-0092：「检测 / 重新检测」主操作 + 内联实时转录 + 「在会话中查看」跳转 + i18n（中英）。
5. [ ] 验证（Rock `build` / 单测 + 手动 boot 观察）+ 文档 + 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0091 | 执行器「安装 + 启动」状态模型与专属助理 LLM 探测服务 | [REQ-0091_ROCK_RUNNER_LLM_PROBE](../requirement/REQ-0091_ROCK_RUNNER_LLM_PROBE.md) | draft |
| REQ-0092 | 执行器管理面板 UI 重构 + LLM 运行过程展示 | [REQ-0092_ROCK_RUNNER_PROBE_UI](../requirement/REQ-0092_ROCK_RUNNER_PROBE_UI.md) | draft |

## 6. 关键影响点

- **Rock 仓库（`workspace/rock/packages/rock`）**：`rock-tool-inventory`（`types.ts` / `probe.ts` / `index.ts` / `client/*` + `locales.ts` + CSS）、`rock-bot-manager`（`index.ts` 的 `installedTools()` 消费）。
- **前端**：`ToolInventorySection.tsx` 重构、新增探测过程转录区、i18n、CSS token 化。
- **后端**：`detect()` / `detectState()` Remote、`ctx.on('session/event')` 记录、`agents.create` + `agentPresets.mount('assistant')` 拉起。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表 + 本 plan + 2 个 requirement。

## 7. 风险与依赖

- **专属助理 LLM 可用性**：探测依赖 `seagull-cloud` 路由 + 专属助理 agent 已同步（`getAssistants()` 非空）；离线/未配 key 时需降级（回退 `--version` 快检或明确错误态）。
- **「启动状态」口径**：各执行器长驻形态不同（`dsh web` 端口 / `opencode serve` / `codex daemon` socket / `pi server`），探测命令由助理 LLM 自主组合；回写 JSON 由宿主严格校验，失败即降级为「仅安装」。
- **会话可见性（两者都要）**：探测在真实专属助理会话中运行，需 attach 到工作区并暴露 sessionId，供「在会话中查看」跳转；避免每次探测污染会话列表（复用既有会话或一次性会话）。
- **依赖注入**：`rock-tool-inventory` 现为 `static inject = []`；新增对 `agents` / `agentPresets` / `sessions` 的可选读取（`ctx.get`），装配顺序需保持可选、缺省降级。
- **LLM 探测较慢**：需 pending 态 + 超时/取消；首屏用轻量快检保证即时反馈。

## 8. 备注

- 分支：Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库）。
- UI 规范：`workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，禁裸 HTML）。
