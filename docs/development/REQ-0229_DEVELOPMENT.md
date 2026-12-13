# Development: REQ-0229_RELAY_USER_TURN_RECONSTRUCTION_FIX

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0229 |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-1fee6edc-61ec-4641-bdb6-b6badae392c6 |
| 创建日期 | 2026-12-13 |
| 关联 Commit | `db4a10d8` fix(connector): relay 路径 user 轨迹重建修复（REQ-0229） |

## 2. 实现摘要

REQ-0228 用「末位 user 内容」重建 relay 轨迹，但实测 wire 协议为 `anthropic-messages`，该协议把 `<system-reminder>`/`<skill_content>`/`Time sampled` 快照与 `tool_result` 块都打包成 `role:user`，导致：真输入丢失（turn1 正文变成 `Time sampled …`）、工具结果被误标为 user 消息、`relayTurn` 膨胀、`relayLastUser` 被污染。

本 REQ 修正 relay 路径的「新 user 轮」识别，并把工具结果正确落到 `agent_parts`。

关键设计：

1. **识别修正**：`relayNewUserContent` 末位向前扫描时，用 `relayRealUserText` 跳过 runtime-context 快照（前缀 `<system-reminder`/`<skill_content`/`<available_skills`/`Time sampled while preparing`）与 `tool_result` 块，只返回真实 user 文本。
2. **工具结果落 part**：新增 `relayToolResults` 提取请求体里的工具结果（anthropic user `tool_result` 块 / responses `function_call_output`）；`recordRelayToolResults` 按 `toolCallId` 匹配上一轮 assistant 的 `tool_call` part，写 `tool_result` part（`is_error`→`status=error` + `error` 字段），不 `$inc` turn、不当作 user。
3. **幂等**：请求体带全量历史，`recordRelayToolResults` 先查 `tool_result` part 是否已存在，已落过则跳过。
4. **思考落 part**：`relayAssistantFromRawText` 三协议解析器新增 `reasoning` 提取（chat `reasoning_content` / responses `reasoning` output / anthropic `thinking` 块与 `thinking_delta`），`recordRelayAssistant` 落 `reasoning` part（`type=reasoning`），解决「agent 思考不展示」。

## 3. 代码改动点

| 仓库 | 文件 | 改动 |
|------|------|------|
| Seagull | `llm-proxy/llm-proxy.service.ts` | 新增 `RelayToolResult`/`RelayAssistant`/`RUNTIME_CONTEXT_PREFIXES`/`isRuntimeContextSnapshot`/`relayRealUserText`/`relayResultText`/`relayToolResults`；`relayNewUserContent` 改走 `relayRealUserText`；`rebuildRelayTurn` 提取 tool_result 并调 `recordRelayToolResults`；`recordRelayAssistant` 提取并落 `reasoning` part；三协议解析器补 `reasoning` 提取 |
| Seagull | `llm-proxy/llm-proxy.service.spec.ts` | 新增 3 条用例：anthropic relay 跳过 runtime-context 快照、tool_result 落 part 不当作 user 轮、thinking 块落 reasoning part |

## 4. 测试与验证

- Seagull：`jest llm-proxy.service.spec.ts` → **20 tests 全过**（含 3 条新用例）。
- Seagull：`tsc -p apps/agents/tsconfig.app.json --noEmit` → exit 0；`eslint` 改动文件 → 无告警。

## 5. 遗留

- 存量失真会话（如 `rock-relay-314084d9-…`）不回扫，历史错误轨迹仍在（可选另开迁移）。
- 快照跳过按前缀匹配（`<system-reminder`/`<skill_content`/`<available_skills`/`Time sampled while preparing`）；DSH 未来新增其它注入前缀时需同步补。
- chat-completions 的 `role:tool` 工具结果仍只跳过不落 part（本次未覆盖，属独立增强）。
