# Requirement: REQ-0111_LLM_PROXY_SESSION_PERSISTENCE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0111 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（LLM Proxy / Rock 中继） |
| 所属 Plan | [LLM_PROXY_SESSION_PERSISTENCE_PLAN](../plan/LLM_PROXY_SESSION_PERSISTENCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-21 |
| 最后更新 | 2026-11-21 |
| 分支 | Seagull 仓库 `apps/agents` + `app/frontend`；Rock 仓库 `rock/connector-client`（`cloud-llm-adapter`） |

## 2. 需求描述

### 2.1 背景

Seagull 管理台的「bot session 详情」展示 `agent_sessions` 集合，而 LLM Proxy（`/v1/chat/completions`、`/v1/bots/{agentBotId}/chat/completions` 及 Responses 变体）是**无状态转发层**：只写 assistant 的 `agent_messages`（不带 `sessionId`），**不创建 `agent_sessions`**。因此 Rock「调试 bot」及外部工具经 Proxy 的交互在 bot session 详情里不可见。

### 2.2 目标

1. LLM Proxy 转发的每次交互都持久化到 `agent_sessions`：`sessionType: 'chat'`、`ownerType: 'agent'`、`ownerId = agentBotId`。
2. **session id 与 Rock 保持一致**：Rock 中继透传 DSH `sessionId`（如 `bot-test-…`）；直连无 `sessionId` 时由 Seagull 生成唯一 id（`bot-${randomUUID()}`）。有 `sessionId` 归并、无则每次请求随机。
3. 每次交互记录 user + assistant 消息到 `agent_messages`（带 `sessionId`），并追加进 session 的 `messageIds`；user 在转发前落库、assistant 在结束时落库。
4. session 打 `metadata.source = 'llm-proxy'`，管理台 bot session 详情**可见来源标记、可按来源筛选**。

### 2.3 验收条件

- [ ] `ChatCompletionRequest` / `ResponsesRequest` 增加可选 `sessionId`；Rock `cloud-llm-adapter` 请求体透传 DSH `sessionId`。
- [ ] Proxy 任一转发路径（Chat/Responses × 流式/非流式）都会确保 `agent_sessions` 存在（`sessionType: 'chat'`、`ownerType: 'agent'`、`ownerId: agentId`、`id: sessionId`、`metadata.source: 'llm-proxy'`），同一 `sessionId` 多轮归并到同一 session。
- [ ] user 与 assistant 消息均写入 `agent_messages`，`sessionId` 正确回填，且消息 id 追加进 session 的 `messageIds`。
- [ ] session `title` 由首条 user 消息截取（无 user 消息时回退占位）。
- [ ] 直连无 `sessionId` 时生成稳定唯一 id，不抛错、不静默丢。
- [ ] `listSessions`/`countSessions` 支持 `source` 过滤（`metadata.source`），管理台可筛选「LLM Proxy」来源，并在列表/详情展示来源标签。
- [ ] 不改动既有 8 步流水线（鉴权/渠道/额度/记忆/路由）；额度统计（`recordUsage` 现有聚合）不回归。
- [ ] Seagull 管理台 bot session 详情能列出、点开、按来源筛选调试产生的 session。

## 3. 技术方案摘要

- **状态模型**：复用 `agent_sessions`（新增 `sessionType: 'chat'` 记录，`ownerType` 沿用 `'agent'`）与 `agent_messages`（补 `sessionId`、补 user 消息），无结构变更；`metadata.source` 用于来源标记，新增 `metadata.source` 索引。
- **会话确保**：`LlmProxyService` 直接注入 `AgentSession` model（已检测无循环依赖），新增 `ensureProxySession(sessionId, agentId, title)`（`findOneAndUpdate` upsert + `$set: lastActiveAt`）。
- **消息落库**：转发前落 user 消息、结束时落 assistant 消息（均带 `sessionId`），并原子 `$push` 进 session 的 `messageIds`；`responsesToChatRequest` 翻译层透传 `sessionId`。
- **来源筛选**：`listSessions`/`countSessions` 加 `source` 参数映射 `metadata.source`；`runtime.controller.ts` 加 `@Query('source')`。
- **透传**：Rock `cloud-llm-adapter` 在请求体带 `sessionId`（DSH session id）；直连客户端可省略，Seagull 侧回退生成。

### 影响范围

- **Seagull 后端**：`apps/agents/src/modules/connectors/llm-proxy/`（types / service）、`connectors.module.ts`；`modules/runtime/`（persistence / controller）；`schemas/agent-session.schema.ts`。
- **Seagull 前端**：`services/agentService.ts` + `components/agent-detail/`（session 列表/详情）。
- **Rock 仓库**：`workspace/rock/packages/rock/cloud-llm-adapter/src/adapter.ts`。
- **数据库**：`agent_sessions`（新增写入 + `metadata.source` 索引）、`agent_messages`（补字段 + 补 user 消息）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0111_DEVELOPMENT.md) | 未开始 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- LLM Proxy 会话持久化与「编排 session」（task/plan/meeting）是两条独立链路；本需求只补 Proxy 链路的 `chat` session，来源用 `metadata.source='llm-proxy'` 区分。
- session 粒度：Rock 中继按 DSH `sessionId` 归并；直连路径无 `sessionId` 时每次请求随机生成（不跨请求归并）。
- `ownerType` 沿用 `'agent'`（不新增 `'bot'`），避免扩展 schema enum 与全链路类型。
- 相关既有 REQ：REQ-0014（LLM Proxy）、REQ-0027（LLM Relay）、REQ-0039（LLM Proxy Responses）。
