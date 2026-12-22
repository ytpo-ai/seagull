# Requirement: REQ-0227_RELAY_SESSION_FINGERPRINT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0227 |
| 所属 Feature | [connector](../feature/CONNECTOR.md) |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296） |
| 所属项目 | Seagull + Rock |
| Agent Name | lead |
| Agent Session | （root agent） |
| 状态 | done |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

PLAN-0296 的目标是让 Seagull 的 `llm_logs` / `agent_sessions` 按「会话」归并执行器的 LLM 调用。但 Rock 下发任务到外部执行器（Codex / DSH）后，执行器的 LLM 请求经 `rock-llm-relay`（127.0.0.1:4090）转发到云端时，**请求里不携带执行器自己的 session id**：

- **Codex**：不支持自定义会话头；`subagent-codex` 只能把父会话 id 写进子进程环境变量 `DSH_PARENT_SESSION_ID`，Codex 不读取。
- **DSH 执行器**（`deepseek-harness`）：`llm-pi-ai` 的 anthropic 请求体不带 `sessionId`；会话亲和头 `compat.sendSessionAffinityHeaders` 默认关闭，且 DSH 配置 schema 未暴露该开关。
- **不允许改执行器源码**：否则用户必须使用「我们修复过的执行器版本」才能工作，不可接受。

因此需要 **relay 侧基于请求内容补全会话标识**，让云端能按会话归并，并尽量区分「同一输入的不同会话」。

### 2.2 目标

在不修改执行器、不增加执行器配置的前提下，由 `rock-llm-relay` 为每次 LLM 请求派生稳定的会话 id 并注入 `x-rock-session-id`：

- **会话指纹**：`sha256(首条 user message + 请求 model)`。
- **首条回复二级匹配**：`sha256(首条 assistant 回复)`；会话有了回复后按「首条消息 hash + 首条回复 hash」匹配，不再依赖消息数（首条回复是概率性的，同输入两会话几乎不会相同）。
- **首轮水位**：尚无回复时，按「请求消息数 + 响应新增 1 条 assistant」判定新会话（会话结束后同输入再发 → 首请求数低于水位 → 新会话）。
- **会话 id 格式**：`rock-relay-{UUID}`。
- **链路透传**：relay 注入 → cloud gateway 透传 → `llm_logs.rockSessionId` / `sessionId` 归并。

### 2.3 验收条件

- [x] relay 对无会话头的请求，派生 `rock-relay-{UUID}` 并注入 `x-rock-session-id`。
- [x] 同一会话的后续请求按「首条消息+模型 hash」+「首条回复 hash」复用同一 id（不依赖 messageCount）。
- [x] 会话结束后再发同样输入：首请求消息数低于水位 → 判为新会话（新 UUID）。
- [x] 入站已带 `x-rock-session-id` / `x-session-id` 时，以请求头为准。
- [x] gateway 对 `/v1/*` LLM Proxy 路径透传 `x-rock-session-id` / `x-session-id` / `x-conversation-id` / `x-seagull-*`。
- [x] `llm-relay-logs.jsonl` 记录 `rockSessionId` / `messageCount` / `replyHash`。
- [x] 单测覆盖：指纹派生、同会话复用、新会话判别、回复 hash 匹配、模型进指纹、入站头优先。

## 3. 技术方案摘要

详见 [LLM_LOG_FORWARD_LOG.MD](../technical/LLM_LOG_FORWARD_LOG.MD) 与 `rock/packages/rock/rock-llm-relay/README.md`。

- **指纹**：`relayModelInfo()` 从请求 body 取首条 user message + 原始 model，`fingerprintOf()` 算 sha256。
- **二级键**：`firstAssistantToolUse()` 取请求历史里首条 assistant 的第一个 `tool_use` 块，`toolUseHashOf()` 序列化 `{id,name,input}` 后算 sha256（tool_use 会随历史回传，无需解析 SSE）。
- **缓存**：`derivedSessions: Map<fingerprint, DerivedSession[]>`，匹配优先级「toolUseHash 命中 → 无工具调用的 pending 会话 → 水位判定」。
- **id**：`startDerivedSession()` 生成 `rock-relay-${randomUUID()}`。
- **注入**：`sessionHeaders()` 在无入站 `x-rock-session-id` 时补上派生 id。
- **网关**：`app/backend/apps/gateway/src/gateway-proxy.service.ts` 对 LLM Proxy 路径透传溯源头。

### 影响范围

- **后端（Rock）**：`rock-llm-relay/src/{relay.ts,types.ts}`。
- **后端（Seagull）**：`app/backend/apps/gateway/src/gateway-proxy.service.ts`（透传）。
- **配置/Deploy**：`app/data/seed/skills/rock-config-codex.md`（Codex `env_http_headers`，可选）。
- **前端**：无。
- **数据库**：无 schema 变更，仅 `llm_logs.rockSessionId` 落值。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0227_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-12-13 | gateway 丢溯源/session 头、relay 默认值、relay 指纹补全演进 | [fix](../fix/2026-12-13-llm-log-provenance-header-missing.md) |
| 2026-12-22 | 首条 assistant 回复常为空导致二级键失效，改用首条 tool_use 序列化 hash | [fix](../fix/2026-12-22-relay-session-fingerprint-tooluse.md) |

## 5. 备注

- **已知限制**：
  - 同输入、同首条工具调用概率极低（tool_use 的 `id` 随机），但理论上有碰撞可能。
  - relay 不解析响应流，响应按 +1 条 assistant 估算；失败/空响应会多算 1。
  - 缓存为内存态：relay 重启后水位/工具调用映射清零，进行中的会话可能被拆分（后续可持久化）。
  - 若执行器不携带完整历史（首条 assistant 的 tool_use 被压缩掉），退回消息数判据。
  - 纯文本回复（无 tool_use）的会话仍依赖水位判定；reasoning（思考）哈希可作后续增强（需 relay 旁路解析响应流）。
- **依赖**：PLAN-0296（session trace 归并口径）、REQ-0147/0148（会话头透传基础）。
