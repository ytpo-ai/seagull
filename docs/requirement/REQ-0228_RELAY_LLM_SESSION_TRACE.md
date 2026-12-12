# Requirement: REQ-0228_RELAY_LLM_SESSION_TRACE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0228 |
| 所属 Feature | [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296，follow-up） |
| 所属项目 | Seagull + Rock |
| Agent Name | lead |
| Agent Session | （root agent） |
| 状态 | draft |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

PLAN-0296 已让「执行器检测」（路径①：`cloud-llm-adapter` + `gateway-reporter`）的会话轨迹经 connector-event 全量重建落库。但**外部执行器（Codex / DSH）经 `rock-llm-relay`（127.0.0.1:4090）对 LLM 的裸调用（路径②）没有任何 gateway-reporter 事件上报**；同时 REQ-0225 又把 `llm-proxy` 直通路径的「消息落库」移除了（改为只回 usage/cost/llm_logs，消息由 connector-event 重建）。

于是路径②的 `agent_session` 建了、`llm_logs` 记了，唯独 `agent_messages` 轨迹为空——前端 Agent 详情 Session 里只能看到会话列表，看不到任何对话轨迹。

实证（MongoDB）：
- `agent_sessions` 全部 145 条 `metadata.source=llm-proxy`，其中 `relay-*` 会话 140+ 条 `messageIds=0`（空轨迹）。
- `agent_messages` 74 条全部 `metadata.source=connector-event`，只覆盖 `runner-detect-*`（路径①），relay 会话无任何消息。

### 2.2 目标

对经 `rock-llm-relay` 的 LLM 调用，在 **seagull 后端 `llm-proxy` 直通路径**从请求 `messages`/`input` 列表 + 直通响应重建会话轨迹（user/assistant 消息 + assistant 工具调用 parts），写入 `agent_messages` + `agent_parts` 并挂到 `agent_sessions.messageIds`，使前端 Agent 详情 Session 能像路径①一样看到对话轨迹。

### 2.3 验收条件

- [ ] `rock-llm-relay` 转发注入 `x-rock-llm-source: llm-relay`；`cloud-llm-adapter` 注入 `x-rock-llm-source: llm-adapter`。
- [ ] gateway 对 LLM Proxy 路径透传 `x-rock-llm-source`。
- [ ] `llm-proxy` 的 `ConnectorProvenance` 解析 `relaySource`；仅 `relaySource === 'llm-relay'` 时重建消息（路径①不重复落）。
- [ ] 每个 relayed 请求 = 一轮：写 1 条 user（末位 user 内容）+ 1 条 assistant（响应正文，tool_calls 落 `tool_call` parts），`turn` 按会话单调递增。
- [ ] 压缩安全：执行器会话压缩（历史变短）后不产生重复消息；去重不依赖「消息数水位」。
- [ ] 单测覆盖：relaySource 门控、三协议解析、turn 递增、压缩后不重复。

## 3. 技术方案摘要

详见 [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296，本次增补 §10）与代码。

- **门控（区分 cloud-llm-adapter vs rock-llm-relay）**：新增溯源头 `x-rock-llm-source`（`llm-adapter` | `llm-relay`），不再用 `relayed` 判别（rock → Seagull LLM 语义上都应 `relayed=true`，二者都算 relayed）。
  - `rock-llm-relay` 转发时注入 `llm-relay`；`cloud-llm-adapter` relay 路径注入 `llm-adapter`。
  - gateway `LLM_PROVENANCE_HEADERS` 加 `x-rock-llm-source` 透传；`llm-proxy` `extractProvenance` 解析进 `ConnectorProvenance.relaySource`。
- **重建**：`beginPassthroughTurn` 写 user；`recordPassthroughResult` 写 assistant（正文 + tool_calls → parts）。仅 `relaySource === 'llm-relay'` 生效；路径①（`llm-adapter`）继续由 connector-event 重建，不双写。
- **去重/水位（压缩安全）**：不重放完整历史，改为「按轮增量」：
  - per-session `turn` 计数：在 `agent_session` 上原子 `$inc`（与请求历史是否压缩无关）。
  - user 去重用「上一条已写 user 内容」水位（存 `agent_session.metadata`），而非消息数——压缩只删历史、不删「当前轮的新 user 输入」，故可靠。
- **粒度边界**：relay 只见裸 LLM HTTP 调用，无 step/turn 执行级事件，故重建到 user/assistant（含 assistant 的 `tool_call`）；`system` 提示词与 `tool.result` 本轮不重建（它们出现在被压缩的历史里，跨轮重放不可靠），后续按同样「增量 + 内容水位」思路增强。

### 影响范围

- **Rock**：`rock-llm-relay/src/{types.ts,relay.ts}`（注入 `x-rock-llm-source: llm-relay`）、`cloud-llm-adapter/src/adapter.ts`（注入 `llm-adapter`）。
- **Seagull 后端**：`gateway/src/gateway-proxy.service.ts`（透传头）、`connectors/llm-proxy/{llm-proxy.types.ts,llm-proxy.controller.ts,llm-proxy.service.ts}`（解析 + 重建）、`llm-proxy.service.spec.ts`。
- **前端**：无。
- **数据库**：无 schema 变更（复用 `agent_messages`/`agent_parts`/`agent_sessions`；最多 `agent_session.metadata` 加 user 内容水位字段）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0228_DEVELOPMENT.md) | 待补充 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **已知限制**：
  - relay 路径只能重建 user/assistant（+ tool_call），不含 tool.result / step 执行级轨迹（属执行器内部，需执行器侧上报，另开需求）。
  - 「上一条 user 内容」水位是内容比对：同一 user 内容连续出现两次会算作同一条（合法去重，极端重复输入会被合并）。
  - 会话压缩若把「当前轮 user 输入」也摘要化（极少见），则本轮 user 可能缺失，assistant 仍正常。
- **依赖**：PLAN-0296（轨迹落库口径）、REQ-0225（connector-event 重建 + llm-proxy 去重）、REQ-0227（relay 稳定会话 id）。
