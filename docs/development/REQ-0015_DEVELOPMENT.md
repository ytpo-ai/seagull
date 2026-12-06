# Development: REQ-0015_CONNECTOR_SESSION_CONTEXT（Connector Session + Context 端点）

> 关联 Plan：`docs/plan/SEAGULL_CP_M3_EVENT_INGESTION_PLAN.md` · Requirement：`docs/requirement/REQ-0015_CONNECTOR_SESSION_CONTEXT.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0015_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地外部 agent「感知角色」的连接/上下文通路（P2）：

- `POST /v1/connectors/sessions`：Bearer agent key → agentId，建会话（绑定角色 + 解析注入层），返回 `sessionId + contextLayers`。
- `GET /v1/connectors/sessions/:id/context`：返回 `RoleContext`（identity + memory + skills + tier + model）。
- `POST /v1/connectors/sessions/:id/complete`：结束会话（幂等）。
- `createSession` 幂等（B3）：`idempotencyKey` 唯一，或无 key 时 `connectorType+agentId+scenario` 复用未结束会话。
- 越权防护：session 归属校验（A 的 key 不能读 B 的 session）。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 端点位置 | 实现在 `apps/agents`，`@Controller('v1/connectors')`（全路径 `/api/v1/connectors/*`）；gateway 通用改写 `/v1/*` → `/api/v1/*`（对外唯一入口 `:3100`） |
| 原始响应 | controller 用 `@Res()` 返回原始 JSON（绕过全局 `ResponseInterceptor`），与 `/v1/chat/completions` 风格一致 |
| 幂等（B3） | `connector_sessions.idempotencyKey` 唯一稀疏索引；无 key 时按 `connectorType+agentId+scenario+status=active` 复用 |
| 上下文组装 | 复用 `MemoryRouterService.recall`（scope=self，query 为空、best-effort）+ `resolveRoleTier`（4 级）+ `resolveContextLayers` |
| 会话持久化 | 新增 `connector_sessions` 集合（区别于内建 runtime 的 `agent_sessions`） |

## 3. 实现改动

- `schemas/connector-session.schema.ts`：`connector_sessions` 集合（sessionId 唯一 + idempotencyKey 唯一稀疏 + 复合索引）。
- `modules/connectors/connector-session.service.ts`：createSession / getContext / completeSession / assertOwnedSession。
- `modules/connectors/connector-session.controller.ts`：三个 REST 端点（Bearer 鉴权 + `@Res()` 原始 JSON）。
- `contracts/agent-connector.interface.ts`：`CreateSessionInput` 增加 `idempotencyKey`。
- `connectors.module.ts`：注册 schema + service + controller。
- `apps/gateway/src/gateway-proxy.service.ts`：`/v1/*` 通用前缀改写（`/v1/chat/completions` → `/v1/*`）。

## 4. 验证结果

- `connector-session.service.spec.ts` 5 用例通过：新建会话、idempotencyKey 幂等复用、getContext tier 映射（technical-architect→manager）、归属不匹配抛 Forbidden、session 不存在抛 NotFound。
- `build:agents` + `build:gateway` 编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- **getContext 记忆召回**：query 为空，Mem0 召回可能返回空（身份内核为主）；后续可支持按「最近记忆」或调用方带 query 的召回。
- **运行时冒烟未做**：编译 + 单测通过，未对活体 MongoDB/Redis/Mem0 做 `nest start` 端到端验证。
