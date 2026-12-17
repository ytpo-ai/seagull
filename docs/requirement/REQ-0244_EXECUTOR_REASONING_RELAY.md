# Requirement: REQ-0244_EXECUTOR_REASONING_RELAY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0244 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MODEL_REASONING_LEVEL_PLAN](../plan/AGENT_MODEL_REASONING_LEVEL_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-be296251-5596-448d-84cb-19c1831b1b4c |
| 关联 Commit | `f8f2853590` feat(rock): 执行器推理等级透传（seagull-identity + rock-tasks + cloud-llm-adapter）；`88235f1e31` feat(rock): checklist 下发默认档；`560deaa0` feat(rock): config skill 写 reasoningEfforts |
| 状态 | done |
| 创建日期 | 2026-12-17 |
| 最后更新 | 2026-12-17 |

## 2. 需求描述

### 2.1 背景

rock 端启动 bot（`rock-tasks.launchSession`）时 `agentOptions` 不传 `reasoningEffort`，`cloud-llm-adapter` 既不声明推理档位也不透传，导致 bot 默认等级无法下发到执行器，执行器也无法覆盖。

### 2.2 目标

1. `seagull-identity` 从认领下发的 `model.reasoning` 解析 bot 默认等级。
2. `rock-tasks` 启动时把默认等级塞进 `agentOptions.reasoningEffort`。
3. `cloud-llm-adapter` 声明 6 档推理等级并在请求体透传 `reasoning_effort`，供执行器模型选择器展示与覆盖。

### 2.3 验收条件

- [ ] 认领 bot 有 `model.reasoning` 时 `reasoningOf(botId)` 返回 `{ enabled, effort }`。
- [ ] `launchSession` 构建的 `agentOptions.reasoningEffort` 等于 bot 默认 effort（enabled 时）。
- [ ] `cloud-llm-adapter` 的模型元数据声明 6 档 `reasoning.efforts`；请求体带 `reasoning_effort`。
- [ ] 执行器模型选择器改选等级后，请求 `reasoning_effort` 随之变化（覆盖 bot 默认）。

## 3. 技术方案摘要

- `seagull-identity/types.ts`：`BotModelInfo` 增 `reasoning`；`service.ts` 增 `reasoningOf`。
- `rock-tasks/index.ts`：`launchSession` 读 `reasoningOf`，enabled 时写 `agentOptions.reasoningEffort`。
- `cloud-llm-adapter/adapter.ts`：`listModels`/`resolveModel` 声明 `reasoning.efforts` + `defaultEffort`；三个 `buildXxxBody` 透传 `options.reasoningEffort` 为 `reasoning_effort`。

### 影响范围

- **rock**：`seagull-identity`、`rock-tasks`、`cloud-llm-adapter`
- **API**：无新增对外 API，仅内部 adapter 元数据与请求体字段

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0244_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- rock 为独立 git 仓库，提交需在 rock 仓库内完成。
- 覆盖依赖 DSH 模型选择器对 `reasoningEffort` 的原生覆盖（已具备，无需改 DSH 内核）。
