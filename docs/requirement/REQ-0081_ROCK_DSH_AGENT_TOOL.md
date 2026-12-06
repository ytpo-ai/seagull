# Requirement: REQ-0081 Rock 接入 DSH 作为 agent 工具

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0081 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_DSH_AGENT_TOOL_PLAN](../plan/ROCK_DSH_AGENT_TOOL_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-progress |
| 创建日期 | 2026-11-18 |
| 最后更新 | 2026-11-18 |

## 2. 需求描述

### 2.1 背景

Rock 的 agent 执行后端 = bot 绑定的 `toolType`。`dsh` 这个 toolType 已在 UI/探测/smoke-test 层存在，但运行时委派只接入了 `codex`：`rock-app/cordis.patch.yml` 仅注册 `subagent-codex` + 全局 `subagent_codex` 工具，`rock` preset persona 硬编码 codex，`rock-tasks.launchSession` 也硬编码 `presetId = 'rock'`。DSH 本身（`@deepseek-ai/dsh-subagent-dsh-sdk`）尚未作为执行后端接入。

### 2.2 目标

1. 在 `rock-app` bundle 注册 DSH subagent 提供方（`dsh-subagent-dsh-sdk`，providerName `dsh`），使 DSH 成为可委派的执行后端。
2. per-bot `toolType` 绑定真正生效：bot 绑定 `dsh` 时委派给嵌套 DSH 运行时，绑定 `codex` 时委派给 Codex，替换硬编码 codex。
3. 未知 toolType（pi/opencode/acp/claude-code 等）回退 codex，保持既有行为。

### 2.3 验收条件

- [ ] `rock-app/package.json` 增加 `@deepseek-ai/dsh-subagent-dsh-sdk` 依赖。
- [ ] `rock-app/cordis.patch.yml` 注册 `subagent-dsh-sdk`（providerName `dsh`，`dshHome` 绝对路径 / `profile` / `provider` / `model` / `env` 可配）。
- [ ] 委派工具下沉到 per-tool 预设：`rock-codex`（tool-subagent provider codex）、`rock-dsh`（tool-subagent provider dsh），toolName 统一 `subagent`，persona 不再硬编码 codex。
- [ ] `rock-tasks.launchSession` 按 `seagullIdentity.toolBindingOf(botId)` 路由到对应预设（codex→rock-codex、dsh→rock-dsh、其余回退 rock-codex）。
- [ ] `assistant` preset 不受影响。
- [ ] 单测（rock-tasks preset 路由）+ rock-app 真实组合测试通过；`build:artifacts` + `build:check` 通过。

## 3. 技术方案摘要

- **提供方**：`dsh-subagent-dsh-sdk` 是 DSH 原生 `SubagentProvider`，spawn 独立 DSH 子进程走 stdio JSON-RPC（`profile` + `patches` + 隔离 `dshHome`），支持 `agentOptions`（provider/model/reasoningEffort/maxTokens）。
- **委派工具作用域**：把 `tool-subagent` 从 Host 全局改为 per-tool 预设内（isolated scope），每个 bot 只暴露其绑定的委派工具，toolName 统一 `subagent`。
- **路由**：`rock-tasks.launchSession` 读 `ctx.get('seagullIdentity').toolBindingOf(botId)` → toolType → 预设 id 映射。

### 影响范围

- **Rock bundle**：`packages/bundle/rock-app/cordis.patch.yml`、`package.json`。
- **Rock 插件**：`packages/rock/rock-tasks/src/index.ts`（launchSession 路由）。
- **测试**：`rock-tasks/tests/rock-tasks.spec.ts`、`rock-app` 组合测试。
- **文档**：`docs/technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD`、`docs/feature/CONNECTOR.md`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0081_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- `dsh-subagent-dsh-sdk` 需要绝对 `dshHome`；子进程 provider/model/env 首版以 `deepseek-official` + `DEEPSEEK_API_KEY` env 提供，后续可按 bot 的 LLM（seagull-cloud / 自定义 provider）通过 `patches`/`agentOptions` 深化。
- 子进程 profile 首版用 SDK 默认 `sdk`，工具集按需后续通过 `patches` 注入。
