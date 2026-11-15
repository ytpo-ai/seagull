# Requirement: CONNECTOR_REQ-017_RESPONSES_TOOL_ROUNDTRIP

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-017 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient / LLM Proxy） |
| 所属 Plan | [CONNECTOR_LLM_PROXY_RESPONSES_PLAN](../plan/CONNECTOR_LLM_PROXY_RESPONSES_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-16 |
| 最后更新 | 2026-11-16 |

## 2. 需求描述

### 2.1 背景

REQ-016 只覆盖纯文本轮。Codex 作为 agentic 工具，会通过 `tools`（如 `exec_command`）执行命令/改文件——这需要 LLM Proxy 支持**工具往返**：把 codex 的 `tools` 透传上游，把上游的 tool call 翻译回 Responses 的 `function_call` 输出项，并接收 codex 下一轮回传的 `function_call_output` 输入项。

### 2.2 目标

1. 上游 `ProxyService` + `OpenAICompatibleAdapter` 支持透传 `tools` 并解析 `tool_calls`（非流式 + 流式 delta）。
2. Responses ↔ chat 的工具翻译：`function_call`/`function_call_output` 输入项 ↔ chat `tool_calls`/`tool` role 消息；上游 `tool_calls` ↔ Responses `function_call` 输出项 + `response.function_call_arguments.delta/done` 流式事件。
3. codex 工具轮端到端跑通（模型请求命令 → codex 执行 → 结果回传 → 模型继续）。

### 2.3 验收条件

- [ ] `ProxyService.chat/streamChat` 能透传 `tools`，上游返回 `tool_calls` 时能正确解析（含 finish_reason=tool_calls）。
- [ ] Responses 请求中的 `function_call`/`function_call_output` 输入项正确翻译为 chat `tool_calls`/`tool` role。
- [ ] 上游 `tool_calls` 正确翻译为 Responses `function_call` 输出项（非流式 + 流式 delta 事件）。
- [ ] codex 0.153.4 工具轮（如请求执行命令）端到端跑通。
- [ ] 纯文本轮（REQ-016）回归不破。

## 3. 技术方案摘要

- 上游工具能力：`StandardRequestBody` 增 `tools`/`tool_choice`、messages 支持 `tool` role 与 `assistant.tool_calls`；`ChatResponse.message` 增 `tool_calls`；`OpenAICompatibleAdapter.parseResponse` 解析 `tool_calls`；流式 transformer 解析 `tool_calls` delta。
- Responses 翻译：`responsesToMessages()` 识别 `function_call`/`function_call_output` 输入项 → chat `tool_calls`/`tool`；`internalToResponses()`/`responsesStreamEvents()` 把上游 `tool_calls` → `function_call` 输出项 + `response.function_call_arguments.delta/done`。
- `LlmProxyService` 工具往返走同一条 `resolvePipelineByBotId` + `buildPipeline` 流水线，仅翻译层扩展。

### 影响范围

- **后端**：`llm-proxy.service.ts` + `llm-proxy-responses.types.ts`（翻译扩展）；`proxy/proxy.service.ts` + `proxy/adapters/openai-compatible.adapter.ts` + `proxy/adapters/adapter.interface.ts`（上游工具能力）。
- **前端**：无。
- **数据库**：无新集合。
- **API**：无新端点（复用 REQ-016 的 `/responses`）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-017_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **依赖**：REQ-016（Responses 端点基础）先行。
- **风险**：上游 adapter 现为纯文本（`messages` 无 `tool` role、`ChatResponse` 无 `tool_calls`），工具支持需动到共享 `ProxyService`，可能影响内建 runtime 的 LLM 通路，需回归验证。
- **约束**：`reasoning.encrypted_content` 不在本需求范围（defer）。
