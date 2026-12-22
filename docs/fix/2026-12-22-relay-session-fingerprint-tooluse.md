# Fix 记录：rock-llm-relay 会话指纹二级键从「首条回复」改为「首条 tool_use」

## 1. 基本信息

- 标题：rock-llm-relay 会话指纹二级键从「首条回复」改为「首条 tool_use」
- 日期：2026-12-22
- 负责人：lead（root agent）
- 关联 Plan：[SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296）
- 关联 Requirement：[REQ-0227](../requirement/REQ-0227_RELAY_SESSION_FINGERPRINT.md)
- 所属 Feature：[connector](../feature/CONNECTOR.md)
- 所属项目：Seagull + Rock
- 内部编号：2026-12-22-relay-session-fingerprint-tooluse
- Agent Name：lead
- Agent Session：session-1318de10-ea78-480e-8cad-0678dff78be2
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：REQ-0257 一个任务（opencode 会话 `ses_d65ced0bdffeRZfT4rGmUeco2Y`）在 seagull DB 落成 3 个不同 `agent_sessions`（`rock-relay-3e18565f` / `rock-relay-003c2d18` / `rock-relay-7df06d1e`），会话轨迹被拆散。
- 触发条件：执行器不带 `x-rock-session-id`（opencode/dsh/codex 的常驻专属助理形态），relay 靠内容指纹归并；执行器上下文压缩（summarize / `<conversation-checkpoint>`）时消息数回落。
- 影响范围：所有「请求不携带会话头」的执行器（opencode / dsh / codex）。
- 严重程度：中

## 3. 根因分析

- 直接原因：`sessionForFingerprint` 的二级键用「首条 assistant 回复文本」的 sha256（`replyHash`）。opencode 的 assistant 回复文本经常为空——该会话 `text` part 仅 6 个、`tool` part 131 个、`reasoning` part 107 个——导致 `replyHash` 几乎永远拿不到，退化成「消息数水位判定」。水位假设消息数单调递增，而 summarize 压缩使消息数回落（44→43，低于水位 45），被误判为「新会话」。
- 深层原因：assistant 文本不是「稳定存在」的二级键；`tool_use` 才是——它在后续请求中被回传（`tool_result` 需关联 `tool_use_id`）、有内容、且 `id` 随机，天然满足「同会话稳定 + 相同输入会话必区分」。
- 相关模块/文件：`rock/packages/rock/rock-llm-relay/src/relay.ts`（`sessionForFingerprint` / `firstAssistantText` / `replyHashOf`）。

## 4. 修复动作

- 修复方案：把二级键从 `replyHash`（assistant 文本 hash）改为 `toolUseHash`（首条 assistant 第一个 `tool_use` 块的 `{id,name,input}` 规范化序列化后 sha256）。命中 `toolUseHash` 即复用会话、跳过水位；仅当首条 assistant 无 `tool_use`（纯文本回复）时才退回水位。
- 代码改动点：
  - `relay.ts`：`firstAssistantText`/`replyHashOf` → `firstAssistantToolUse`/`toolUseHashOf`（新增 `AssistantToolUse` 接口）；`sessionForFingerprint`/`startDerivedSession` 参数与字段 `replyHash` → `toolUseHash`；`RelayModelInfo` 字段、`handleLlm`、`record` 同步改名。
  - `types.ts`：`DerivedSession.replyHash` → `toolUseHash`；`RelayForwardLog.replyHash` → `toolUseHash`。
  - `store.ts`：`parseDerivedSession` 解析 `toolUseHash`。
  - `tests/rock-llm-relay.spec.ts`：两个 replyHash 用例改为 tool_use 版（「消息数下降仍按首条工具调用匹配」「转发日志记录工具调用 hash」）。
- 兼容性处理：`relay-sessions.json` 旧 `replyHash` 字段不再解析（开发环境，重启后重新派生会话 id，无历史兼容负担）。

## 5. 验证结果

- 验证步骤：
  1. `npx vitest run packages/rock/rock-llm-relay/tests/rock-llm-relay.spec.ts` → 25 用例全绿（含「消息数下降仍按首条 tool_use 匹配」用例）。
  2. `tsc -b packages/rock/rock-llm-relay/tsconfig.json --force` → 无错误。
  3. `oxlint` 改动文件 → 仅 2 条 `forwardMcpBody` 处既有告警（`no-base-to-string`/`no-floating-promises`），非本次引入。
- 验证结论：通过
- 测试与检查：单测 25/25 通过；类型检查通过；lint 无新增告警。

## 6. 风险与后续

- 已知风险：
  - 纯文本回复（无 `tool_use`）的会话仍依赖水位判定（此类执行器少见）。
  - 相同输入、相同首条 tool_use 理论上仍可能碰撞（`id` 随机使概率极低）。
  - 真正压缩（首条消息变 `<conversation-checkpoint>`）会改变 fingerprint，属另一类问题，本次不覆盖。
- 后续优化：`reasoningHash`（思考内容 hash）作为优先二级键——reasoning 每轮都有且内容非空，但需 relay 在 `pipeResponse` 旁路解析响应流；作为 `toolUseHash` 的上一档增强。
- 是否需要补充功能文档/API文档：是（已同步更新 REQ-0227、LLM_LOG_FORWARD_LOG.MD、rock-llm-relay README、SESSION_TRACE_INGESTION_PLAN）。
