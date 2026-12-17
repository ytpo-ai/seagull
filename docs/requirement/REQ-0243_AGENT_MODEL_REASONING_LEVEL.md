# Requirement: REQ-0243_AGENT_MODEL_REASONING_LEVEL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0243 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MODEL_REASONING_LEVEL_PLAN](../plan/AGENT_MODEL_REASONING_LEVEL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-be296251-5596-448d-84cb-19c1831b1b4c |
| 关联 Commit | `01d28f8d` feat(agent-bot): PLAN-0302 bot 默认推理等级（前端选择器 + claim 下发 + llm-proxy 透传应用） |
| 状态 | done |
| 创建日期 | 2026-12-17 |
| 最后更新 | 2026-12-17 |

## 2. 需求描述

### 2.1 背景

bot 编辑 UI 的「模型设置」tab 只能整包选模型，无法给模型指定默认推理等级；`agent.model.reasoning.effort` 字段虽存在但 UI 不暴露、认领下发不携带、llm-proxy 透传不应用。

### 2.2 目标

1. bot 编辑模型 tab 可配置默认推理等级（`none/minimal/low/medium/high/xhigh`，含「跟随模型」）。
2. 认领下发把 bot 的 `reasoning` 带进 `BotModelInfo`。
3. llm-proxy 透传路径把 `reasoning_effort` 应用到上游（chat-completions / responses）。

### 2.3 验收条件

- [ ] bot 编辑保存「默认推理等级=high」后，`GET /agents/:id` 返回 `model.reasoning = { enabled:true, effort:'high' }`。
- [ ] `/v1/connectors/claims` 返回的 `model.reasoning` 携带 bot 默认等级。
- [ ] llm-proxy 收到 `reasoning_effort=high`（chat-completions/responses）时上游请求带对应 `reasoning.effort=high`，且扩展字段 `reasoning_effort` 不泄漏到上游。
- [ ] 「跟随模型」/未配置等级时不注入 reasoning，行为与现状一致。

## 3. 技术方案摘要

- 前端 `EditAgentModal`：新增 `reasoningEffort` 状态 + 下拉；保存时拼装 `model.reasoning`。
- 后端 `seat-claim.service`：`BotModelInfo` 增 `reasoning`，`toModelInfo` 透出。
- 后端 `llm-proxy.service`：`buildPassthroughPipeline` 后按协议把 `body.reasoning_effort` 转成上游 reasoning 字段并删除扩展字段。

### 影响范围

- **前端**：`app/frontend/src/components/agents/EditAgentModal.tsx`
- **后端**：`seat-claim.service.ts`、`llm-proxy.service.ts`
- **API**：`/v1/connectors/claims` 返回体新增 `model.reasoning`（可选，向后兼容）

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0243_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0244（rock 侧透传 `reasoning_effort`）才能端到端生效，但本需求可独立验收云端部分。
