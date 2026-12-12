# Development: REQ-0227_RELAY_SESSION_FINGERPRINT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0227 |
| 所属 Plan | [SESSION_TRACE_INGESTION_PLAN](../plan/SESSION_TRACE_INGESTION_PLAN.md)（PLAN-0296） |
| 所属项目 | Seagull + Rock |
| Agent Name | lead |
| Agent Session | （root agent） |
| 创建日期 | 2026-12-13 |

## 2. 实现摘要

执行器（Codex / DSH）经 `rock-llm-relay` 调 LLM 时不携带自己的 session id，且不能改执行器源码。改为 relay 侧按请求内容派生会话 id 并注入 `x-rock-session-id`，云端 gateway 透传后落 `llm_logs.rockSessionId`。

匹配策略（按优先级）：

1. `sha256(首条 assistant 回复)` 命中 → 复用（会话已有回复后，不再依赖消息数）。
2. 存在「无回复的 pending 会话」→ 采纳并绑定 replyHash。
3. 无回复请求：`请求消息数 < 水位` → 新会话；否则复用。
4. 水位 = 最近请求消息数 + 1（响应新增 assistant 估算）。

## 3. 代码改动点

| 文件 | 改动 |
|------|------|
| `rock/packages/rock/rock-llm-relay/src/relay.ts` | 指纹 `fingerprintOf`（首条 user message + model）、`replyHashOf`（首条 assistant）、`sessionForFingerprint` 多级匹配、`derivedSessions: Map<fingerprint, DerivedSession[]>`、id 生成 `rock-relay-${randomUUID()}`、`sessionHeaders` 注入 |
| `rock/packages/rock/rock-llm-relay/src/types.ts` | `RelayForwardLog` 增 `messageCount` / `replyHash` |
| `rock/packages/rock/rock-llm-relay/tests/rock-llm-relay.spec.ts` | 指纹/复用/新会话/回复 hash/模型进指纹/入站头优先等用例 |
| `app/backend/apps/gateway/src/gateway-proxy.service.ts` | `/v1/*` LLM Proxy 路径透传 `x-rock-session-id` / `x-session-id` / `x-conversation-id` / `x-seagull-*` |
| `app/data/seed/skills/rock-config-codex.md` | Codex provider 增加 `env_http_headers` 透传 `x-rock-session-id`（可选方案） |

## 4. 测试与验证

- `rock-llm-relay` 主 spec：**23 tests 全过**（含 compaction 下按回复 hash 保持同会话、日志记录 replyHash）。
- `tsc -p packages/rock/rock-llm-relay/tsconfig.json --noEmit`：exit 0。
- oxlint：0 error。
- gateway：新增透传/不透传两条单测通过（`routes issue-redirect-token` 为预先存在失败，与本改动无关）。

## 5. 遗留

- relay 缓存为内存态，重启会清空水位/replyHash 映射；后续可持久化到 `.rock/`。
- relay 不解析响应流，响应消息数按 +1 估算。
- 执行器不携带完整历史（首条 assistant 被压缩）时退回消息数判据。
