# Development: REQ-0244_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0244_DEVELOPMENT |
| 关联 Requirement | [REQ-0244](../requirement/REQ-0244_EXECUTOR_REASONING_RELAY.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_MODEL_REASONING_LEVEL_PLAN](../plan/AGENT_MODEL_REASONING_LEVEL_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-be296251-5596-448d-84cb-19c1831b1b4c |
| 开发日期 | 2026-12-18 |
| 状态 | 已完成 |

## 2. 实现摘要

rock 端两段：① thin-relay 路径——`seagull-identity` 新增 `reasoningOf` 解析认领 bot 默认等级，`rock-tasks` 启动 bot 时把默认等级写入 `agentOptions.reasoningEffort`，`cloud-llm-adapter` 声明 6 档推理等级并透传 `reasoning_effort`；② 外部执行器路径——`LlmProxyChecklist` 下发 bot 默认等级，`rock-config-dsh.md` 部署时把 `reasoningEfforts`（六档映射，DSH 键 `off` 对应 wire 值 `off`）+ `reasoning` 默认档写入外部执行器的 `cordis.patch.yml`。执行器模型选择器改选等级即覆盖 bot 默认（依赖 DSH 原生覆盖能力）。`off` 档位在云端 `llm-proxy` 归一为 `none`（`app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts`）。

## 3. 代码改动点

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-bot-manager/src/types.ts` | `BotModelInfo` 增 `reasoning`；`LlmProxyChecklist` 增 `reasoning` |
| `rock/packages/rock/rock-bot-manager/src/proxy.ts` | `buildLlmProxyChecklist` 增 `reasoning` 参数 |
| `rock/packages/rock/rock-bot-manager/src/index.ts` | `getLlmProxy` 从 `cloudBotRef` 读 `reasoning` 下发 |
| `rock/packages/rock/seagull-identity/src/service.ts` | 新增 `reasoningOf(agentBotId)` |
| `rock/packages/rock/rock-tasks/src/index.ts` | 新增 `resolveBotReasoning`；`launchSession` 设 `agentOptions.reasoningEffort` |
| `rock/packages/rock/cloud-llm-adapter/src/adapter.ts` | 声明 6 档 `reasoning.efforts` + `defaultEffort`；三个 buildBody 透传 `reasoning_effort` |
| `app/data/seed/skills/rock-config-dsh.md` | 写 provider 时补 `reasoningEfforts` 六档 + `reasoning` 默认档（DSH 键 `off`，wire 值 `off`） |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | `applyReasoningEffort` 把 `off` 归一为云端词汇 `none` |

## 4. 验证结果

- [x] 单元测试通过（cloud-llm-adapter + seagull-identity + rock-tasks，69 passed；llm-proxy 24 passed）
- [x] TypeScript 类型检查通过（`pnpm run typecheck`，5 gates passed）
