# Plan: ROCK_LLM_SESSION_ID_PASSTHROUGH_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0267 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-c8399b9a-30e2-4786-b71a-27d8cc58b469 |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-26 |

## 2. 背景

LLM 请求经 Rock 中继到达 Seagull 时缺少会话信息，导致 Seagull 端无法把「同一次任务/会话」的多次 LLM 调用归并到同一个 `agent_sessions` 下。当前存在两类来源：

1. **通过 Rock 发起的任务，外派给外部执行器**（Codex / nested DSH / opencode）：执行器的 LLM 调用经 `rock-llm-relay` 转发，没有携带父 Rock 任务会话 id。
2. **执行器（harness）直连 `rock-llm-relay` 执行会话**：执行器自己的 DSH 会话 id 没有显式透传。

断点定位：

- `rock-llm-relay` 的 `forward()` 只打 `x-seagull-*` 溯源 header，丢弃了入站的会话头（`x-dsh-session-id` / `x-session-id` / `x-conversation-id`），且没有任何生产者写这些头。
- Seagull 侧归并主键只用 `body.sessionId`（`resolveSessionId`），`provenance.rockSessionId` 只进 `llm_log`（可观测），未参与 `agent_sessions` 归并。
- `cloud-llm-adapter` 只把 `sessionId` 放 body，不显式带会话 header。

## 3. 目标

建立「会话 id 透传 + 归并」主干：以 **`x-rock-session-id`**（DSH/Rock 会话 id）作为 Seagull 归并 `agent_sessions` 的主键（优先于 `body.sessionId`），并让 Rock 任务会话 id 能下发到外部执行器，使整个任务的 LLM 调用归并到同一会话。

## 4. 执行步骤

1. [ ] 统一会话 header 命名：`x-dsh-session-id` → `x-rock-session-id`（relay 读取 + Seagull 读取 + 文档同步）。
2. [ ] `rock-llm-relay` 的 `forward()` 透传入站 `x-rock-session-id` / `x-session-id` / `x-conversation-id` 到 Seagull。
3. [ ] Seagull `llm-proxy` 归并主键改为 `provenance.rockSessionId`（`x-rock-session-id`）优先，`body.sessionId` 兜底，最后随机。
4. [ ] `cloud-llm-adapter` 显式带 `x-rock-session-id` header（与 `options.sessionId` 同源）。
5. [ ] Phase 2：`subagent-dsh-sdk` / `subagent-codex` 把 `request.parent.session.id` 经 env 注入子执行器；子执行器 `cloud-llm-adapter` 优先读该 env 覆盖自身 session id（Codex 自定义 header 能力实施时确认，不支持则退化为 body `sessionId` 透传 + 文档标注）。
6. [ ] 测试（relay 转发头断言 + Seagull 归并优先级）+ 文档同步。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0147 | LLM 会话 id 透传主干（改名 + relay 转发 + Seagull 归并 + adapter 带头） | [链接](../requirement/REQ-0147_LLM_SESSION_ID_PASSTHROUGH.md) | in-progress |
| REQ-0148 | 父会话 id 下发给外部执行器（subagent 注入 + 子执行器覆盖） | [链接](../requirement/REQ-0148_PARENT_SESSION_INJECT.md) | in-progress |

## 6. 关键影响点

- **后端（Seagull）**：`llm-proxy.controller.ts` / `llm-proxy.service.ts` / `llm-proxy.types.ts`。
- **Rock（独立仓库）**：`rock-llm-relay`（relay.ts/types.ts）、`cloud-llm-adapter`（adapter.ts）、`subagent-dsh-sdk`、`subagent-codex`。
- **数据库**：无结构变更（复用 `agent_sessions.id`）。
- **API**：新增/透传 header `x-rock-session-id`（原 `x-dsh-session-id` 改名）。
- **文档**：REQ-0027 / REQ-0111 / REQ-0112 / REQ-0136、`LLM_LOG_FORWARD_LOG.MD` 等同步。

## 7. 风险与依赖

- `x-dsh-session-id` 改名需全链路同步，避免新旧名并存造成漏读。
- Codex 是否支持自定义 LLM 请求头（`x-rock-session-id`）需实施时确认；不支持则 Phase 2 对 Codex 退化为 body `sessionId`/conversation 透传并标注限制。
- 父会话 id 经 env 注入仅对「本次 spawn 的子进程」生效，常驻 daemon（socket）复用连接时不随单次委派变化，需确认注入时机。

## 8. 备注

- 与 REQ-0111（LLM Proxy 会话持久化）互补：REQ-0111 补 `agent_sessions` 持久化，本计划补「会话 id 从哪里来、如何透传归并」。
- 与 REQ-0112（relay 转发日志双 session id）互补：本计划让 `rockSessionId` 真正有值并透传。
