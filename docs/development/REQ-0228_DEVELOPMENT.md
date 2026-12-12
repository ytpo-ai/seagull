# Development: REQ-0228_RELAY_LLM_SESSION_TRACE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0228 |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296） |
| 所属项目 | Seagull + Rock |
| Agent Name | lead |
| Agent Session | （root agent） |
| 创建日期 | 2026-12-13 |

## 2. 实现摘要

外部执行器（Codex / DSH）经 `rock-llm-relay` 的 LLM 调用没有 gateway-reporter 事件上报，REQ-0225 又移除了 llm-proxy 直通的消息落库，导致 relay 会话 `agent_session` 建了、`llm_logs` 记了，但 `agent_messages` 轨迹为空。本 REQ 在 seagull 后端 `llm-proxy` 直通路径对 `relaySource==='llm-relay'` 的请求补回消息重建。

关键设计：

1. **门控**：新增溯源 `x-rock-llm-source`（`llm-adapter` | `llm-relay`），不再用 `relayed` 判别（cloud-llm-adapter 与 rock-llm-relay 语义上都应 `relayed=true`）。仅 `relaySource==='llm-relay'` 时重建。
2. **重建**：每个 relayed 请求 = 一轮。`beginPassthroughTurn` 写 user（末位 user 内容），`recordPassthroughResult` 写 assistant（响应正文 + tool_call parts）。
3. **压缩安全水位**：不重放历史；`agent_session.metadata.relayTurn` 自增 + `relayLastUser` 内容水位去重（会话压缩只删历史、不删当前轮 user 输入，故不依赖消息数）。

## 3. 代码改动点

| 仓库 | 文件 | 改动 |
|------|------|------|
| Rock | `rock-llm-relay/src/types.ts` | `PROVENANCE_HEADERS` 加 `llmSource: 'x-rock-llm-source'` |
| Rock | `rock-llm-relay/src/relay.ts` | `forward()` 注入 `x-rock-llm-source: llm-relay` |
| Rock | `cloud-llm-adapter/src/adapter.ts` | relay 路由注入 `x-rock-llm-source: llm-adapter` |
| Rock | 两个 spec | 断言新头 |
| Seagull | `gateway/src/gateway-proxy.service.ts` | `LLM_PROVENANCE_HEADERS` 加 `x-rock-llm-source` |
| Seagull | `llm-proxy/llm-proxy.types.ts` | `ConnectorProvenance.relaySource` |
| Seagull | `llm-proxy/llm-proxy.controller.ts` | `extractProvenance` 解析 `x-rock-llm-source` |
| Seagull | `llm-proxy/llm-proxy.service.ts` | `PassthroughTurnContext`；`beginPassthroughTurn`/`recordPassthroughResult` 重建；`rebuildRelayTurn`/`recordRelayAssistant`；helper `relayNewUserContent`/`relayAssistantFromRawText`（三协议）/`buildRelayAssistantContent`/`parseRelayArguments`；注入 `AgentPart` model |
| Seagull | `llm-proxy/llm-proxy.service.spec.ts` | 门控 / turn 递增 / user 内容水位去重 / tool_call parts 用例 |

## 4. 测试与验证

- Seagull：`jest llm-proxy.service.spec.ts` → **17 tests 全过**（含 3 条新用例）。
- Seagull：`tsc -p apps/agents/tsconfig.app.json --noEmit` + `tsc -p apps/gateway/tsconfig.app.json --noEmit` → exit 0。
- Rock：`vitest run packages/rock/rock-llm-relay packages/rock/cloud-llm-adapter` → **59 tests 全过**。

## 5. 遗留

- relay 路径只能重建 user/assistant（+ assistant 的 `tool_call`），不含 `tool.result` / `step` 执行级轨迹（属执行器内部，需执行器侧上报，另开需求）。
- user 内容水位是内容比对：同一 user 内容连续出现两次会被合并（极端重复输入场景）。
- `agent_session.metadata.relayTurn` / `relayLastUser` 是内存/文档态；多实例并发对同一会话的请求理论上可能竞态（LLM 调用通常串行，风险低）。
- 存量 relay 会话（历史空轨迹）不回扫。
