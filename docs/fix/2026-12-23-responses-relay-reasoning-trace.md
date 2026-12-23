# Fix 记录：openai-responses 协议 relay 流式会话缺失思考记录

## 1. 基本信息

- 标题：openai-responses 协议 relay 流式会话缺失思考记录（reasoning part 与 reasoning token 计量）
- 日期：2026-12-23
- 负责人：lead（root agent）
- 关联 Plan：无（不归属 plan 的 fix）
- 关联 Requirement：[REQ-0229](../requirement/REQ-0229_RELAY_USER_TURN_RECONSTRUCTION_FIX.md)（引入 relay 三协议 reasoning 提取，但仅覆盖非流式 responses 与 anthropic thinking）
- 所属 Feature：[connector](../feature/CONNECTOR.md)
- 所属项目：Seagull
- 内部编号：2026-12-23-responses-relay-reasoning-trace
- Agent Name：lead
- Agent Session：session-e9049018-0f2b-4bc4-9507-0c762f2441df
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：bot0012（B0012「全栈开发-Van.dev-opencode」，配置 `openai-responses` 协议）的会话 `rock-relay-72e3837e-a383-4a83-8960-8fdd2e2f1203` 在 seagull DB 中只有工具记录，没有思考记录。
- 触发条件：bot 使用 `openai-responses` 协议 + 流式（opencode 默认流式）+ 推理模型（`deepseek/deepseek-flash`，`reasoning: { enabled: true, effort: 'high' }`）。
- 影响范围：所有走 `relaySource === 'llm-relay'` 直通重建路径、且 wire 协议为 `openai-responses` 的流式调用，其模型思考（reasoning）均不落库。
- 严重程度：中（不影响对话与工具执行，但会话轨迹视图缺失「思考」段、`totalTokens.reasoning` 恒 0）。

### DB 实测（seagull / MongoDB :27018）

| 指标 | 值 |
|---|---|
| `tool_call` part | 142 |
| `tool_result` part | 139 |
| **`reasoning` part** | **0** |
| `totalTokens.reasoning` | **0** |

## 3. 根因分析

- 直接原因：`llm-proxy.service.ts` 的 `relayResponsesAssistant()`（流式 openai-responses 解析器）只处理了非流式 `output` 数组里的 `reasoning` item，未处理流式 reasoning 事件。
  - 原代码第 `if (typeof obj.delta === 'string') text += obj.delta;` 把所有带 `delta` 字段的事件一律并入正文 `text`，`response.reasoning_summary_text.delta` / `response.reasoning_text.delta` 本应进 `reasoning`，却被并入正文或丢失。
  - 只处理 `response.output_item.added` + `function_call`，完全未处理 `item.type === 'reasoning'` 的 `output_item.added/done` 流式事件。
- 深层原因：REQ-0229 的「思考落 part」只补了非流式 responses `reasoning` output item 与 anthropic `thinking`/`thinking_delta`，漏了 responses **流式** reasoning 事件族（`reasoning_summary_text.delta` / `reasoning_text.delta` / `output_item.done` 的 `reasoning` item）。opencode 走流式，故完全踩中该缺口。
- 相关模块/文件：
  - `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts`（`relayResponsesAssistant` / `usageFromRawText` / `recordedTokensOf` / `recordSessionUsage`）
  - `app/backend/apps/agents/src/modules/proxy/proxy.service.ts`（`ProxyChatUsage`）

## 4. 修复动作

- 修复方案：两处——
  1. **思考落 part**：`relayResponsesAssistant` 按事件类型路由流式 delta；新增 reasoning 事件族解析（摘要/正文 delta、done 全文、`output_item.added/done` 的 `reasoning` item），统一用新增 `relayReasoningText()` 提取（优先 `summary` 摘要，回退 `content` 原始 CoT）。
  2. **reasoning token 计量**：`ProxyChatUsage` 增 `reasoningTokens`；`usageFromRawText` 的 responses/chat-completions 分支从 `output_tokens_details.reasoning_tokens` / `completion_tokens_details.reasoning_tokens` 提取；`recordedTokensOf` 透出 `reasoning`；`recordSessionUsage` 增量写入 `totalTokens.reasoning`。
- 代码改动点：
  - `proxy.service.ts`：`ProxyChatUsage` 增 `reasoningTokens?: number`。
  - `llm-proxy.service.ts`：
    - 新增 `relayReasoningText(item)` 辅助函数（摘要优先、CoT 回退）。
    - `relayResponsesAssistant`：非流式 `reasoning` item 改用 `relayReasoningText`；流式拆分为「`output_text.delta`→text」「`reasoning_summary_text.delta`/`reasoning_text.delta`→reasoning」「`reasoning_summary_text.done`/`reasoning_text.done`→reasoning 全文」「`output_item.added/done` 的 `reasoning` item→权威覆盖」；工具调用分支改用局部 `type` 变量。
    - `usageFromRawText`：responses 与 chat-completions 分支补 `reasoningTokens` 提取。
    - `recordedTokensOf` / `recordSessionUsage` / `recordRelayAssistant`：补 `reasoning` 字段透传与 `totalTokens.reasoning` 增量。
  - `llm-proxy.service.spec.ts`：新增 2 条用例（流式 reasoning 事件落 part + reasoning_tokens 进 session/llm_log；非流式 reasoning output 优先 summary）。
- 兼容性处理：`reasoningTokens`/`reasoning` 均为可选字段，缺省不影响既有 chat/anthropic 路径；`totalTokens.reasoning` 为 output 的子集（breakdown），不影响 `totalTokens.total` 口径。

## 5. 验证结果

- 验证步骤：
  1. `npx jest apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.spec.ts` → **28 tests 全过**（含新增 2 条）。
  2. `npx tsc --noEmit -p tsconfig.json` → 仅 4 条既有错误（`mcp-client.controller.ts` 的 `McpClientServerView` 具名导出），非本次引入。
  3. `npx eslint` 改动 3 个文件 → 0 告警。
- 验证结论：通过
- 测试与检查：单测 28/28 通过；类型检查无新增错误；lint 无告警。

## 6. 风险与后续

- 已知风险：
  - reasoning item 同时含 `summary` 与 `content` 时优先 `summary`（人类可读摘要）；OpenAI gpt-5 系 `content` 为加密 CoT，本就不可展示，取 `summary` 合理。
  - `reasoningTokens` 依赖上游 usage 明细（`output_tokens_details.reasoning_tokens` / `completion_tokens_details.reasoning_tokens`）；上游未上报时仍为 0（与现状一致）。
- 后续优化：
  - **计费口径**：`computePassthroughCost` 目前仍按 `completionTokens`（含 reasoning）以 output 价计费，未把 reasoning 拆到独立 `reasoning` 价（避免与 output 重复计费需同步把 output 减去 reasoning）。如需按 reasoning 独立价计费，另开需求统一 `output = completionTokens - reasoningTokens` 口径。
  - **历史存量**：本次修复对已落库的存量会话（如 `rock-relay-72e3837e-...`）不回溯补写 reasoning part；如需清洗需另补迁移脚本。
- 是否需要补充功能文档/API文档：否（无对外接口变更，仅 relay 轨迹重建与 token 计量内部修复）。
