# Requirement: REQ-0211_ROCK_BOT_NO_MODEL_NAME

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0211 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [AGENT_BOT_IDENTITY_STABILIZATION](../plan/AGENT_BOT_IDENTITY_STABILIZATION_PLAN.md) |
| 所属项目 | Rock（`workspace/rock` 独立仓库） |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-12-08 |
| 最后更新 | 2026-12-08 |

## 2. 需求描述

### 2.1 背景

rock `proxy.ts:66` 把部署清单模型名拼成 `${modelId}/${name}`，`name` 是 bot 的可变显示名；seagull 改名后执行器 cordis 模型名漂移。本需求在 Rock 侧改为用工号。

### 2.2 目标

1. `SeatClaim` / `AssistantRef` 增 `no`，接收云端 claims 透传的工号。
2. `buildLlmProxyChecklist` 稳定键全用工号：`providerId = rock-{no}`、`baseUrl = /v1/bots/{no}`、`modelName = {modelId}/{no}`、`displayName = Rock/{no}`。
3. `getLlmProxy` 透传 `no`（无工号回退 `name` 保兼容）。
4. relay 支持 `/v1/bots/{no}`：解析 no → agentBotId 后转发云端（云端仍按 agentBotId 路由）。
5. 清理 dsh/opencode/codex 旧 provider/agents 配置并重新部署。

### 2.3 验收条件

- [ ] `SeatClaim` / `AssistantRef` 类型含 `no?`
- [ ] `buildLlmProxyChecklist` 输出 `providerId = rock-{no}`、`baseUrl` 含 `/v1/bots/{no}`、`modelName = {modelId}/{no}`，均不再含可变 name
- [ ] `getLlmProxy` 在 `ref.no` 缺失时回退 `ref.name`，不崩
- [ ] relay 对 `/v1/bots/B0004` 与 `/v1/bots/{agentBotId}` 都能路由，云端按 agentBotId 接收
- [ ] 单测覆盖：checklist 用工号 / getLlmProxy 透传 / relay 解析 no→agentBotId / 未命中回退
- [ ] 清理重部署后，执行器 cordis 的 provider key/baseURL/模型名均已用工号，bot 改名不再漂移

## 3. 技术方案摘要

- `proxy.ts`：`buildLlmProxyChecklist(agentBotId, no, modelId, ...)`，`providerId`/`baseUrl`/`modelName`/`displayName` 全部用工号。
- `index.ts`：`getLlmProxy` 取 `ref.no ?? ref.name` 传 `no` 参数。
- `relay.ts` / `index.ts` / `types.ts`：新增 `resolveAgentBotId(routeKey)`，把 `/v1/bots/{no}` 解析成 agentBotId 后转发云端。
- `types.ts`：`SeatClaim` / `AssistantRef` 增 `no?`；`LlmProxyChecklist` 增 `no`。

详见 [plan §5.3](../plan/AGENT_BOT_IDENTITY_STABILIZATION_PLAN.md)。

### 影响范围

- **后端（Rock）**：`seagull-identity` 类型、`rock-bot-manager` checklist、`rock-llm-relay` 路由解析
- **前端（Rock）**：模型名展示顺带受益（显示稳定工号），无需单独改
- **ops**：清理重部署 dsh/opencode/codex

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0211_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0210 的 claims `no` 契约；可按契约先行实现，联调前确认端点已上线。
- 与 REQ-0210 同批发布。
