# Development: REQ-0040_RESPONSES_TOOL_ROUNDTRIP

> 日期：2026-11-16
> Requirement：[REQ-0040](../requirement/REQ-0040_RESPONSES_TOOL_ROUNDTRIP.md)
> Plan：[CONNECTOR_LLM_PROXY_RESPONSES_PLAN](../plan/CONNECTOR_LLM_PROXY_RESPONSES_PLAN.md)
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0040_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 实现摘要

在 REQ-016 纯文本 Responses 端点基础上补齐**工具往返**：上游 `ProxyService`/`OpenAICompatibleAdapter` 支持透传 `tools` + 解析 `tool_calls`，Responses 的 `function_call`/`function_call_output` 输入项 ↔ chat 的 `tool_calls`/`tool` role 互相翻译，使 codex 能发起工具调用、拿到结果、继续执行。

| 交付物 | 位置 | 状态 |
|---|---|---|
| 上游 tools/tool_calls 支持 | `proxy/proxy.service.ts` + `proxy/adapters/openai-compatible.adapter.ts` + `proxy/adapters/adapter.interface.ts` + `proxy/adapters/image-inline.util.ts` | ✅ |
| 内部消息类型扩展（tool role / tool_calls） | `llm-proxy.types.ts`（`ChatCompletionTool`/`ChatCompletionToolCall`/`ChatCompletionMessage`） | ✅ |
| 工具翻译 `responsesToolsToChatTools` | `llm-proxy.service.ts` | ✅ |
| `injectContext` 保留 tool 字段 | `llm-proxy.service.ts` | ✅ |

## 2. 关键代码改动

- **上游**：`StandardRequestBody`/`ChatResponse` 增加 `tools`/`tool_choice`/`tool_calls`/`tool` role；`OpenAICompatibleAdapter.parseResponse` 解析 `tool_calls`；`streamChat` 累加 `tool_calls` delta 到 `result.toolCalls`。
- **请求翻译**：`function_call` → assistant `tool_calls`；`function_call_output` → `tool` role；`responsesToolsToChatTools` 只透传 `type=function`（含 `name`）、递归展开 `namespace`、跳过 `web_search`（**关键修复：codex 发的 `web_search` 无 name，直传会导致上游 422 `tools[8].function: missing field name`**）。
- **响应翻译**：`result.toolCalls` → Responses `function_call` 输出项（含 `status`）；流式 `streamResponsesWith` 原子输出工具调用（`output_item.added → function_call_arguments.done → output_item.done`）。
- **`injectContext`**：`normalized` 保留 `tool_call_id`/`tool_calls`，避免记忆注入时丢工具字段。

## 3. 验证

- `llm-proxy.service.spec.ts` 9/9，新增「Responses 工具翻译：function 透传、namespace 展开、web_search 跳过」回归。
- codex 0.153.4 工具轮端到端跑通：模型发起 `exec_command(pwd)` → codex 本地执行 → `function_call_output` 回填 → 模型继续回复（`pwd` 因本机 sandbox 返回 EPERM，但工具往返协议全通）。
- rock-llm-relay 侧：relay `/responses` 转发 + connector key 注入自测通过（relay → Seagull → 模型返回「你好」）。

## 4. 提交

- seagull：`d0fff29` feat(backend): LLM Proxy 新增 Responses API 端点支持 Codex 接入（含 REQ-016 + REQ-017 + 流式 usage）。
- rock：`a192c96691` feat(rock): Rock ConnectorClient 功能完善（rock-llm-relay 挂载 + `/responses` 转发 + connector key 注入，D-034）。

## 5. 阻塞项 / 待办

- **thin-relay → codex 委派未跑通**（任务分发最后一环）：thin-relay 的 chat/completions 流式路径疑似未把工具调用（`delta.tool_calls`）流式回传给 cloud-llm-adapter，且需确认 `agentId` 是否传成 botId。见 [CONNECTOR_TASK_DISTRIBUTION_DEBUGGING](../fix/2026-11-16-connector-task-distribution-debugging.md)。
- gateway-reporter 把 `run.complete` outcome 字符串化成 `[object Object]`（待修）。
