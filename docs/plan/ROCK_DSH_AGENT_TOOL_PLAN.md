# Plan: ROCK_DSH_AGENT_TOOL_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 需求管理 ID | |
| 所属项目 | workspace/rock（deepseek-harness fork + packages/rock + packages/bundle/rock-app） |
| OpenCode Session | |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-11-18 |

## 2. 背景

Rock（员工本地工作台，ConnectorClient）的 agent 执行后端 = bot 绑定的 `toolType`（`codex / pi / opencode / dsh / acp / claude-code`），thin-relay 委派器把任务委派给绑定工具执行。

现状：`dsh` 这个 toolType 已「半接入」——出现在 bot 绑定选择器（`rock-bot-manager` `DEFAULT_TOOL_TYPES`）、smoke-test 命令（`dsh --profile headless {prompt}`）、工具探测（`rock-tool-inventory` `dsh --version`）中；但**运行时委派只真正接入了 `codex`**：`packages/bundle/rock-app/cordis.patch.yml` 只注册 `subagent-codex` + 全局 `tool-subagent-codex`（toolName `subagent_codex`），`rock` preset 的 persona 硬编码「Delegate to subagent_codex」。`rock-tasks.launchSession` 也硬编码 `presetId = 'rock'`，未按 bot 的 `toolType` 绑定路由。

因此「接入 DSH 作为 agent 工具」= 让 DSH（DeepSeek Harness 自身）成为与 codex 并列的**可选执行后端**：bot 绑定 `toolType: dsh` 时，thin-relay 委派给一个嵌套 DSH 运行时（`@deepseek-ai/dsh-subagent-dsh-sdk`，spawn 独立 DSH 子进程走 stdio JSON-RPC），真正把任务做掉。

## 3. 目标

1. 在 `rock-app` bundle 注册 DSH subagent 提供方（`dsh-subagent-dsh-sdk`，providerName `dsh`），使 DSH 成为可委派的执行后端。
2. 让 per-bot `toolType` 绑定真正生效：`rock-tasks.launchSession` 按 bot 绑定路由到对应委派工具（`codex→subagent`，`dsh→subagent`），替换硬编码 codex。
3. 保持 `assistant` preset 与既有 codex 委派行为不变（未知 toolType 回退 codex）。

## 4. 执行步骤

1. [ ] `rock-app/package.json` 增加依赖 `@deepseek-ai/dsh-subagent-dsh-sdk`。
2. [ ] `rock-app/cordis.patch.yml`：
   - Host 层注册 `subagent-dsh-sdk`（providerName `dsh`；`dshHome` 绝对路径 / `profile` / `provider` / `model` / `env` 走 env 可配）。
   - 移除 Host 层全局 `tool-subagent-codex`，把委派工具下沉到 per-tool 预设（isolated scope，toolName 统一 `subagent`）。
   - 用 `preset-rock-codex`（persona + tool-subagent provider codex）、`preset-rock-dsh`（persona + tool-subagent provider dsh）替换单一 `rock` preset。
3. [ ] `rock-tasks/src/index.ts` `launchSession`：读取 `seagullIdentity.toolBindingOf(botId)` 得到 toolType，映射到预设 id（`codex→rock-codex`、`dsh→rock-dsh`、其余回退 `rock-codex`），替换硬编码 `presetId = 'rock'`。
4. [ ] 测试：更新 `rock-tasks/tests/rock-tasks.spec.ts`（preset 路由）；为 `rock-app` bundle 补 REAL-composition 测试（`subagent-dsh-sdk` 为 product-visible 插件，按 packages/AGENTS.md 要求）。
5. [ ] `build:artifacts` + `build:check` + 相关 lint/typecheck 验证。
6. [ ] 文档更新（见 §6）+ `git commit`。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0081 | Rock 接入 DSH 作为 agent 工具（dsh-subagent-dsh-sdk + per-bot 路由） | [链接](../requirement/REQ-0081_ROCK_DSH_AGENT_TOOL.md) | in-progress |

## 6. 关键影响点

- **Rock bundle**：`workspace/rock/packages/bundle/rock-app/`（cordis.patch.yml + package.json）。
- **Rock 插件**：`workspace/rock/packages/rock/rock-tasks/src/index.ts`（launchSession 路由）。
- **测试**：`rock-tasks/tests/*.spec.ts`、`rock-app` 组合测试。
- **文档**：`docs/technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD`（插件①泛化 + 委派器化语义更新）、`docs/feature/CONNECTOR.md` 追溯表、`docs/dailylog/`。

## 7. 风险与依赖

- `dsh-subagent-dsh-sdk` 要求绝对 `dshHome`，且 spawn 嵌套 DSH 进程有资源开销；子进程的 provider/model/env（DeepSeek key）必须正确，否则委派失败（插件 fail-loud）。
- 子进程 DSH 运行时（`profile: sdk`）默认工具集与 Rock bot 期望可能不一致，首版先以 SDK 默认 profile 跑通，按需后续通过 `patches` 注入。
- per-bot 路由打破「全局 `subagent_codex`」假设：需确认无其它消费者依赖 `rock` preset / 全局 `subagent_codex`（当前仅 `rock-tasks.launchSession` 引用）。
- `pi`/`opencode`/`acp`/`claude-code` 无专门 subagent provider（或未接入），本次不处理，未知 toolType 回退 codex。

## 8. 备注

- 关联技术协议：[AGENT_CONNECTOR_PROTOCOL.MD](../technical/AGENT_CONNECTOR_PROTOCOL.MD)、[ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD](../technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD)。
- DSH 原生提供方实现：`packages/subagent/subagent-dsh-sdk`（`SubagentProvider`，`agentOptions` capability，spawn 独立 DSH 子进程）。
