# Development: REQ-0126_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0126_DEVELOPMENT |
| 关联 Requirement | [REQ-0126_LLM_PROXY_MULTI_PROTOCOL_INBOUND](../requirement/REQ-0126_LLM_PROXY_MULTI_PROTOCOL_INBOUND.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN](../plan/LLM_WIRE_PROTOCOL_AGENT_LEVEL_PLAN.md)（PLAN-0256） |
| Agent Name | dsh |
| Agent Session | session-aad9c832-d00e-41bd-a94b-8df6a91ef747 |
| 开发日期 | 2026-11-26 |
| 状态 | 已完成 |

## 2. 实现摘要

补齐 LLM Proxy 的 anthropic Messages 入站：实现 `anthropicToChatRequest` / `chatResultToAnthropic` 翻译（顶层 `system` → system role；`text`/`tool_use`/`tool_result` 块 → user / assistant(`tool_calls`) / tool），新增 `completeForBotAnthropic` / `streamForBotAnthropic` 复用 8 步流水线 + usage 回收，controller 新增 `POST /v1/bots/{agentBotId}/messages` 路由与 anthropic SSE 处理。原 REQ-0126 脚手架（类型 + 单测，函数未定义）由此跑通。

## 3. 代码改动点

### 后端（Seagull）

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | 实现 `anthropicToChatRequest` / `chatResultToAnthropic` + 辅助翻译（`anthropicMessageToChatMessages` / `anthropicToolsToChatTools` / `anthropicStopReason` / `anthropicUsageOf`）；新增 `completeForBotAnthropic` / `streamForBotAnthropic` + 私有 `completeAnthropicWith` / `streamAnthropicWith`（复用 `resolvePipelineByBotId` + `injectContext` + `proxyService.chat/streamChat`） |
| `apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts` | 新增 `POST bots/:agentBotId/messages`（connector key）+ `handleAnthropicStream`；`LlmLogFailureMeta.wireProtocol` 纳入 `anthropic-messages` |
| `apps/agents/src/modules/connectors/llm-proxy/llm-proxy-anthropic.types.ts` | Anthropic 请求/响应/工具块类型（REQ-0126 脚手架，本轮投入使用） |
| `apps/agents/src/modules/connectors/llm-proxy/llm-proxy-anthropic.spec.ts` | 翻译单测（4 例，原脚手架函数未定义，本轮实现后跑通） |

### 前端

| 文件 | 改动说明 |
|------|----------|
| 无 | — |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 复用 `agent_messages` + `llm_log`，无新集合 |

## 4. 验证结果

- [x] 单元测试通过（Seagull llm-proxy 21 tests，含新增 anthropic 翻译 4 例）
- [x] Lint / TypeCheck 通过（`nest build agents`；eslint 0 error）
- [x] 功能验证通过（翻译函数入参/出参由单测覆盖，chat-completions / responses 回归不破）
- 验证说明：`/messages` 入站路由与 SSE 事件序未做宿主机端到端 curl 冒烟，建议后续补。

## 5. 踩坑记录

- **脚手架半成品**：REQ-0126 先落了 `llm-proxy-anthropic.types.ts` + `.spec.ts`，但 `anthropicToChatRequest` / `chatResultToAnthropic` 未定义，spec 编译不过；本轮先实现函数再跑通 spec。
- **`stop_reason` 映射**：内部 `tool_calls → tool_use`、`length → max_tokens`、其余 `end_turn`。
- **流式 usage**：`message_start` 阶段拿不到 `input_tokens`，改由 `message_delta` 携带 `{ input_tokens, output_tokens }`，Rock 侧从 `message_delta` 取全量 usage。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
