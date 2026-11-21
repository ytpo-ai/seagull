# Plan: LLM_PROXY_SESSION_PERSISTENCE_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（LLM Proxy / Rock 中继） |
| 需求管理 ID | REQ-0111 |
| 所属项目 | Seagull（apps/agents + frontend）；Rock（cloud-llm-adapter） |
| OpenCode Session | — |
| 状态 | draft（开发待用户确认） |
| 优先级 | high |
| 创建日期 | 2026-11-21 |

## 2. 背景

Seagull 管理台的「bot session 详情」（`GET /agents/runtime/sessions`，按 `ownerType=agent + ownerId=agentBotId` 过滤）展示的是 **`agent_sessions`** 集合。

而 Rock「调试 bot」以及外部工具经 LLM Proxy 的转发链路，走的是 **无状态 LLM Proxy**（`/v1/chat/completions` 与 `/v1/bots/{agentBotId}/chat/completions` 及 Responses 变体）。现状：

- 仅 `recordUsage` 写 `agent_messages`，且**只记 assistant、不记 user、不带 `sessionId`**。
- **不创建 `agent_sessions`**。

因此 `agent_messages` 里有零散记录，但没有 session 挂载，bot 的 session 详情恒为空，不符合预期。

## 3. 目标

1. LLM Proxy 转发的**每次交互**都持久化到 `agent_sessions`（`sessionType: 'chat'`、`ownerType: 'agent'`、`ownerId = agentBotId`）。
2. **session id 与 Rock 保持一致**：Rock 中继转发时透传 DSH 的 `sessionId`（如 `bot-test-…`）；直连无 `sessionId` 时由 Seagull 生成唯一 id（`bot-${randomUUID()}`）。有 `sessionId` 就按它归并，没有则每次请求一个随机 session。
3. 每次交互**同时记录 user 与 assistant 消息**到 `agent_messages`，带 `sessionId`，并追加进 session 的 `messageIds`。user 消息在**转发前**落库，assistant 在**结束时**落库。
4. session 打 `metadata.source = 'llm-proxy'`，用于区分「LLM Proxy 会话」与「内部编排会话」。
5. 管理台 bot session 详情能**列出、点开、按来源筛选**这些记录（来源标签 + 筛选）。

## 4. 执行步骤

1. [ ] **Seagull `llm-proxy.types.ts` / `llm-proxy-responses.types.ts`**：`ChatCompletionRequest` / `ResponsesRequest` 增加可选 `sessionId` 字段。
2. [ ] **Seagull `connectors.module.ts`**：`MongooseModule.forFeature` 注册 `AgentSession`；`llm-proxy.service.ts` 注入 `AgentSession` model，新增 `ensureProxySession(sessionId, agentId, title)`（upsert：`sessionType:'chat'`、`ownerType:'agent'`、`ownerId:agentId`、`id:sessionId`、`metadata:{source:'llm-proxy'}`，并维护 `lastActiveAt`）。
3. [ ] **Seagull `llm-proxy.service.ts`**：改造落库逻辑 → 转发前落 user 消息（首条）、结束时落 assistant 消息，均带 `sessionId`，并原子 `$push` 进 session 的 `messageIds`；Chat/Responses × 流式/非流式四条路径共用同一落库逻辑（`responsesToChatRequest` 需透传 `sessionId`）。
4. [ ] **Rock `cloud-llm-adapter`**：`stream()` 请求体透传 `sessionId`（DSH session id），让 Seagull 侧能按会话关联多轮 LLM 请求。
5. [ ] **Seagull 后端来源筛选**：`agent-session.schema.ts` 加 `metadata.source` 索引；`runtime-persistence.service.ts` 的 `listSessions`/`countSessions` 加 `source` 过滤；`runtime.controller.ts` 加 `@Query('source')`。
6. [ ] **前端**：`agentService.ts` 类型加 `metadata`/`source`；session 列表加「仅看 LLM Proxy」筛选；session 列表/详情渲染「来源」标签。
7. [ ] **单测 + 端到端**：proxy service 单测覆盖 session 创建/复用、user+assistant 落库、`sessionId` 透传与直连生成、来源标记与筛选；手动验证「调试 bot → Seagull 管理台 bot session 详情可见 + 来源标签 + 筛选」。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0111 | LLM Proxy 会话持久化到 agent_sessions（与 Rock 同 session id + 来源标记/筛选） | [REQ-0111_LLM_PROXY_SESSION_PERSISTENCE](../requirement/REQ-0111_LLM_PROXY_SESSION_PERSISTENCE.md) | draft |

## 6. 关键影响点

- **Seagull 后端**：`apps/agents/src/modules/connectors/llm-proxy/`（`llm-proxy.types.ts` / `llm-proxy-responses.types.ts` / `llm-proxy.service.ts`）、`connectors.module.ts`；`modules/runtime/`（`runtime-persistence.service.ts` / `runtime.controller.ts`）；`schemas/agent-session.schema.ts`（`metadata.source` 索引）。
- **Rock 仓库**：`workspace/rock/packages/rock/cloud-llm-adapter/src/adapter.ts`（请求体透传 `sessionId`）。
- **Seagull 前端**：`services/agentService.ts` + `components/agent-detail/`（session 列表/详情）。
- **数据库**：`agent_sessions`（新增写入 + `metadata.source` 索引）、`agent_messages`（补 `sessionId`、补 user 消息）；**无结构变更**（仅使用 `metadata` + 新增索引）。

## 7. 风险与依赖

- **session id 语义**：已定 —— 有 `sessionId` 按它归并，无则随机 `bot-${randomUUID()}`。
- **会话 title**：由首条 user 消息截取（如 `调试Bot【Coder-F】` 首行），无 user 消息时回退占位。
- **模块依赖**：已检测 —— `ConnectorsModule` 不 import `RuntimeModule`，且无任何模块反向依赖 `ConnectorsModule`，**无循环依赖**。采用直接注入 `AgentSession` model 内联实现 `ensureProxySession`，避免引入重型 `RuntimeModule`。
- **幂等/并发**：同一 `sessionId` 的多次 LLM 请求用 `findOneAndUpdate` upsert 归到同一 session；`messageIds` 用 `$push` 原子追加。
- **额度/记忆不回归**：本次只新增 session/message 持久化与来源筛选，不改 8 步流水线的鉴权/渠道/额度/记忆/路由逻辑；`recordUsage` 现有额度聚合（按 `role:'assistant'` 统计）不回归。

## 8. 备注

- 需求属「fix + 小范围 feature」：根因是 LLM Proxy 缺会话持久化；修复集中在 Seagull 后端 `llm-proxy` + 来源筛选，Rock 仅透传一个字段。
- 分支：Seagull 仓库（本仓库）`apps/agents` + `app/frontend`；Rock 仓库 `rock/connector-client`（`cloud-llm-adapter`）。
- `ownerType` 采用 `'agent'`（沿用现有 enum，无需扩展 schema），LLM Proxy 会话与内部编排会话的区分由 `metadata.source='llm-proxy'` 承载。
