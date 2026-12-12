# Fix 记录：agent bot Session 消息内容大面积为空

## 1. 基本信息

- 标题：agent bot Session 消息内容大面积为空（推理模型思考/工具调用轮次落空 + 流式 usage 取错对象）
- 日期：2026-12-13
- 负责人：dsh（lead）
- 关联 Requirement：无（独立 fix）
- 所属 Feature：[agent/runtime](../feature/AGENT_RUNTIME.md)（Session 查询）
- 所属项目：Seagull + Rock
- 内部编号：2026-12-13-agent-bot-session-empty-message（文件名即标识）
- Agent Name：dsh
- Agent Session：session-428fb11d-ec41-4d69-bc32-e6f9a4292181
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：打开某 agent bot 详情页（如 `产品技术Leader B0005`，`/agents/6b19248bce8d28e391194fb8`）的 Session 标签，消息列表里**绝大多数 assistant 消息内容为空**（显示「暂无消息内容 / -」），Token 输出（output）也恒为 0。
- 触发条件：bot 经 Rock/DSH 执行、其 LLM 调用经云端 LLM Proxy 以 **Anthropic Messages 协议** 直通转发，且 bot 绑定的模型为**推理模型**（如 `deepseek-v4-pro`，响应含 `thinking` 思考块 + `tool_use` 工具调用块）。
- 影响范围：所有推理模型 bot 的 Session 消息轨迹（`metadata.source=llm-proxy`）；Rock 侧 `gateway-reporter` 上报链路（`metadata.source=connector-event`）同样丢弃正文。
- 严重程度：高（核心观测能力「Session 消息轨迹」几乎不可用）。

## 3. 根因分析

- 直接原因（云端 LLM Proxy，`app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts`）：
  1. `assistantTextFromRaw` 只提取 `text_delta`/`text` 文本块，**丢弃 `thinking_delta`（思考）与 `tool_use`（工具调用）**。推理模型的绝大多数轮次是「思考 + 调工具、无最终文本」，于是 `content` 落空。
  2. `usageFromRawText` 对流式 Anthropic 响应用 `.find(Boolean)` 取到**第一个** usage（`message_start`，其 `output_tokens` 恒为 0），而不是最后一个 `message_delta` 里的真实 `output_tokens`，导致 output 恒记 0。
- 深层原因（Rock 侧，`rock/packages/rock/gateway-reporter/src/m3.ts`）：
  `assistant/message` 事件被只映射成 `llm.usage`（仅 tokens），`tool/result` 也只映射 `toolId/ok/error`，**正文/思考/工具调用/工具结果全部丢弃**；云端 `connector-event.service.ts` 的 `routeUsageEvent` 又以 `content: ''` 落库。
- 相关模块/文件：
  - `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts`
  - `app/backend/apps/agents/src/modules/connectors/connector-event.service.ts`
  - `rock/packages/rock/gateway-reporter/src/m3.ts`

## 4. 修复动作

- 修复方案：
  1. `usageFromRawText`（anthropic-messages 分支）：合并多条 usage——`input/cache` 取首条、`output_tokens` 取末条非 0（新增 `lastNonZero` 辅助）。
  2. `assistantTextFromRaw`：改为返回 `{ text, thinking?, toolCalls? }`，anthropic 分支补充捕获 `thinking_delta`、`tool_use`（含 `input_json_delta` 累积参数）；`recordPassthroughResult` 落库时：`content` 优先正文，无正文回退为 `[思考]…` / `[工具调用]…`，思考与工具调用同步写入 `metadata.reasoning` / `metadata.toolCalls`。
  3. Rock `m3.ts`：`assistant/message` 在 `llm.usage` payload 中补齐 `content`/`reasoning`/`toolCalls`；`tool/result` 补齐 `content`。
  4. 云端 `connector-event.service.ts` 的 `routeUsageEvent`：改用 `payload.content` 落 content（无正文时同样回退思考/工具调用），并写 `metadata.reasoning`/`metadata.toolCalls`。
- 代码改动点：上述 3 个文件（详见 §3 相关模块/文件）。
- 兼容性处理：无接口/数据结构变更；`content` 为空时的回退仅影响展示，不改变原「正文优先」语义。

## 5. 验证结果

- 验证步骤：
  1. 单元测试：`llm-proxy.service.spec.ts`（新增 anthropic 流式 usage 合并 + 思考/工具调用回填 + text_delta 正文 3 个用例）、`connector-event.service.spec.ts`（新增 content 回填用例）、rock `m3.spec.ts`（新增正文/思考/工具调用/工具结果保留用例）全部通过。
  2. 实测 DeepSeek `/anthropic/v1/messages` 流式响应确认：`message_start` 的 `output_tokens=0`、思考在 `thinking_delta`、工具调用在 `tool_use`+`input_json_delta`、真实 output 在 `message_delta`，与修复假设一致。
  3. 类型检查：`tsc --noEmit`（agents app + rock gateway-reporter 包）通过；eslint 通过。
- 验证结论：通过。
- 测试与检查：后端 12+8 用例通过，rock 12 用例通过，tsc/eslint 通过。

## 6. 风险与后续

- 已知风险：历史已落库的空消息不会被回溯修正（只对修复后的新消息生效）；如需清洗历史空 `content` 且含 `metadata.reasoning`/`metadata.toolCalls` 的存量数据，需另行补迁移。
- 后续优化：
  1. `assistantTextFromRaw` 目前未覆盖 `chat-completions` / `openai-responses` 协议的推理内容（`reasoning_content` / `reasoning` summary），如未来 bot 改用这两类协议需同步补齐。
  2. Rock `connector-event` 落出的消息当前未挂到 `agent_sessions`（sessionId 在 `connector_sessions`，属另一条链路），如需在 Session 视图呈现 task-execution 轨迹，需单独打通。
- 是否需要补充功能文档/API文档：否（本次无接口/数据结构变更）。
