# Development: REQ-0027_LLM_RELAY

> 日期：2026-11-14
> Requirement：[REQ-0027](../requirement/REQ-0027_LLM_RELAY.md)
> Plan：[SEAGULL_CP_M4B_REPLAN_ROCK_PLAN](../plan/SEAGULL_CP_M4B_REPLAN_ROCK_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0027_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

LLM 链路经 Rock 中转（D-034）：外部工具的 LLM 调用 `base_url → Rock 内网转发端点 → Seagull`，Rock 统一注入溯源，云端据此记录溯源（认领校验完整落地依赖 REQ-002 `seat_claims`，本需求先落溯源管道）。

| 交付物 | 位置 | 状态 |
|---|---|---|
| Rock 内网转发端点（`/v1/bots/{agentBotId}/chat/completions` + 溯源注入） | Rock `packages/rock/rock-llm-relay/`（commit `7220ea2cc2`） | ✅ done |
| 云端 LLM Proxy 接受溯源 header | `modules/connectors/llm-proxy/llm-proxy.controller.ts` | ✅ done |
| 云端 LLM Proxy 记录溯源到 `agent_message.metadata.provenance` | `modules/connectors/llm-proxy/llm-proxy.service.ts` | ✅ done |
| `ConnectorProvenance` 类型 | `modules/connectors/llm-proxy/llm-proxy.types.ts` | ✅ done |

## 2. 关键代码改动

- **Rock `rock-llm-relay`**：`parseRelayRoute('/v1/bots/{agentBotId}{pathSuffix}')` 解析 agentBotId；`forward` 注入 `x-seagull-agent-bot-id` / `x-seagull-connector-client-id` / `x-seagull-employee-id` / `x-seagull-relayed=true`，SSE 透传云端响应。
- **Seagull `LlmProxyController.extractProvenance`**：读取 `x-seagull-*` header → `ConnectorProvenance { agentBotId, employeeId, connectorClientId, relayed }`。
- **Seagull `LlmProxyService`**：`resolvePipeline` 透传 provenance，`recordAssistantMessage` 在 `relayed=true` 时把 `provenance` 写入 `agent_message.metadata.provenance`。

## 3. 验证

- 云端：`llm-proxy.service.spec.ts` 含「经 Rock 中转（relayed）时把溯源写入 usage 元数据」用例；`npx jest apps/agents/src/modules/connectors` 39 测试通过。
- Rock：`rock-llm-relay.spec.ts`（route 解析 + 溯源注入 + SSE 透传）在 Rock 仓库（node ≥24.9）已验证。

## 4. 提交

- seagull：`c6fa45b` feat(connector): LLM Proxy 接受 Rock 中转溯源（D-034）。
- rock：`7220ea2cc2` feat(rock): rock-llm-relay — LLM 内网转发端点 + 溯源注入（D-034）。

## 5. 阻塞项 / 待办

1. **认领校验补齐**：云端 `seat_claims[agentId]==employeeId` 的 LLM 链路强制校验，在 REQ-002 `seat_claims` 落地后由 LLM Proxy 复用 `SeatClaimService.assertClaimedBy` 补齐（本需求先落溯源管道）。
2. **`responses` API 路径**：Codex 的 `wire_api` 需为 `chat`（`/chat/completions`），`responses` 路径后续扩展。
