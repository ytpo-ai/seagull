# Gateway API 文档

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `gateway`（文件名即标识） |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-5c46548c-bdd9-47ae-b3d1-a35e93df0d91 |
| 创建日期 | 2026-03-02 |
| 最后更新 | 2026-12-06 |

## 1. 概述

Gateway 是前后端之间的**统一入口**，对外屏蔽后端微服务拆分细节（前端无感切换），对内负责**鉴权 → 签名 → 转发 → 操作日志**四件事。

- 对外入口：`http://localhost:3100/api`（端口 `GATEWAY_PORT`，默认 3100）
- 服务角色：统一入口、鉴权、请求签名、路由分发、操作日志
- 实现位置：
  - 转发：`app/backend/apps/gateway/src/gateway-proxy.service.ts`
  - 鉴权：`app/backend/apps/gateway/src/gateway-auth.guard.ts`
  - 入口控制器：`gateway.controller.ts`（`/api/*`）、`gateway-v1.controller.ts`（`/v1/*`）

本文档只维护 Gateway 自身的**转发策略**与**鉴权策略**；各业务接口定义见各服务文档，不在本文件重复。

## 2. 转发策略

### 2.1 目标服务

| 服务 | 环境变量 | 默认地址 |
|------|---------|---------|
| Agents | `AGENTS_SERVICE_URL` | `http://localhost:3002` |
| Legacy | `LEGACY_SERVICE_URL` | `http://localhost:3001` |

### 2.2 路由规则

按 `resolveTarget()` 的**优先级**从上到下匹配，命中即返回：

1. **`/v1/*`** → Agents（OpenAI-compatible 外部接入通道，改写为 `/api/v1/*`）
2. **以下 `/api/*` 前缀** → Agents：

   | 前缀 | 前缀 | 前缀 |
   |------|------|------|
   | `/api/agents` | `/api/tools` | `/api/v1/mcp` |
   | `/api/v1/mcp-client` | `/api/skills` | `/api/memos` |
   | `/api/models` | `/api/model-management` | `/api/providers` |
   | `/api/usage` | `/api/dashboard` | `/api/prompt-registry` |
   | `/api/agent-action-logs` | `/api/llm-logs` | `/api/inner-messages` |
   | `/api/inner-message-subscriptions` | `/api/message-center/inner-messages` | `/api/work-queue` |
   | `/api/hr/evaluations` | `/api/connectors` | |

3. **其余 `/api/*`** → Legacy（兜底）

### 2.3 路径改写

| 原始路径 | 改写后路径 |
|---------|-----------|
| `/v1/...` | `/api/v1/...`（前置 `/api`） |
| 其余 | 原样透传 |

### 2.4 超时策略

| 场景 | 环境变量 | 默认值 |
|------|---------|--------|
| 默认 | `GATEWAY_PROXY_TIMEOUT_MS` | 30s |
| SSE 流式 / 长连接 | `GATEWAY_SSE_PROXY_TIMEOUT_MS` | 1800s（30 分钟） |
| Debug Run | `GATEWAY_DEBUG_RUN_TIMEOUT_MS` | 180s |

走 SSE 长超时的路径：`/api/agents/tasks/:id/events`、`/v1/chat/completions`、`/v1/responses`、`/v1/bots/:id/responses`。

超时后网关抛 `GatewayTimeoutException`；其余转发失败抛 `BadGatewayException`。

### 2.5 流式（SSE）转发

命中以下任一条件时，网关以 `responseType: stream` 转发并流式回传：

- 路径为 `/api/agents/tasks/:id/events`
- `Accept` 头包含 `text/event-stream`
- `/v1/chat/completions` 且 body `stream: true`
- `/v1/responses` / `/v1/bots/:id/responses` 且 body `stream: true`

流式响应附加头：`Cache-Control: no-cache, no-transform`、`Connection: keep-alive`、`X-Accel-Buffering: no`。

### 2.6 透传头

网关只向下游透传：`content-type`、`authorization`、`x-request-id`（缺省时生成 UUID），并附加鉴权上下文头（见 §3.7）。

## 3. 鉴权策略

### 3.1 两条通道

- `/api/*`：由 `GatewayAuthGuard` 统一鉴权（流程见 §3.2）。
- `/v1/*`：**不走** `GatewayAuthGuard`，`Authorization: Bearer` 原样透传，由下游 Agents 服务解析 **Agent API Key（`sk-agent-`）** 与 **Connector API Key（`sk-connector-`）**。

### 3.2 鉴权流程（`/api/*`）

1. **公开路径判定**（无需 Token）：
   - 白名单：`/api/auth/login`、`/api/auth/login/mfa`、`/api/auth/invite-login`、`/api/auth/reset-password/set`、`/api/auth/verify`、`/api/auth/refresh`、`/api/invitations/validate`、`/api/health`
   - 前缀：`/api/bootstrap/`
2. **提取 Bearer Token**：优先 `Authorization: Bearer <token>`，其次 query 参数 `access_token`。
3. **按前缀分流**：
   - `sk-proj-` → Project API Key 认证（§3.3）
   - `sk-agent-` → Agent API Key 透传（§3.4）
   - 其余 → 员工 JWT 认证（§3.6）

### 3.3 Project API Key 认证（`sk-proj-`）

项目级网关认证：对原始 key 做 SHA-256 哈希，查询 `ProjectApiKey`（`keyHash` + `isActive: true`）。

- 认证成功构建 `userContext`（`employeeId: proj-key:<id>`，`role: project-api-key`）。
- 附加 `projectApiKeyContext`：`projectId`、`allowedAgentIds`、`keyId`、`keyName`，供下游按项目/Agent 范围鉴权。
- 异步更新 `lastUsedAt`，不阻塞认证。

### 3.4 Agent API Key 透传（`sk-agent-`）

Agent（bot）级代理鉴权凭证（REQ-0167）：网关**不挂 DB 模型、不解析**，仅透传 Bearer 给 Agents 服务，由下游 `resolveAgentByKey` 解析。

- 附加 `agentApiKeyContext = { authMode: 'agent-api-key' }`。
- 占位 `userContext`（`employeeId: agent-key:passthrough`，`role: agent-api-key`），仅用于签名链路，无员工语义。

### 3.5 Connector API Key 透传（`sk-connector-`）

Rock 客户端**员工级**凭证，与项目级 `sk-proj-`、Agent 级 `sk-agent-` 分层。网关**不解析、不分支**——该 key 只经 `/v1/*` 通道透传（`/v1/*` 不走 `GatewayAuthGuard`），由下游 Agents 服务的 `ConnectorClientService.resolveClientByKey` 解析出 `{ clientId, employeeId }`。

- 校验：原始 key 做 SHA-256 哈希，查询 `ConnectorClient`（`keyHash` + `isActive: true`）。
- 使用场景：
  - `/v1/connectors/*`：Rock 上报（`report`）、心跳（`heartbeat`）、工具状态（`tool-status`）、会话注册（`gateway/sessions`）等
  - `/v1/bots/{agentBotId}/chat/completions|responses|messages`：Rock 中转 LLM（D-034）
  - `/v1/bots/{agentBotId}/mcp-key`：bot key 供应（REQ-0175）
  - `/v1/bots/{agentBotId}/skills/{slug}`：按 slug 取 skill 全文（REQ-0109）
  - `/v1/bots/{agentBotId}/deploy-skills`：该 bot 的「部署到执行 Agent」skill 清单（含完整 markdown，REQ-0207/REQ-0208）

### 3.6 员工 JWT 认证

- 用 `JWT_SECRET` 调用 `verifyEmployeeToken` 校验并解析 payload。
- 查询 `Employee` 获取 `role` / `tier`，构建 `userContext`（`employeeId`、`email`、`role`、`issuedAt`、`expiresAt`）。
- **管理员写操作拦截**：以下团队管理写操作仅 `tier === 'admin'` 或 `role ∈ {founder, co_founder, ceo, cto}` 可执行，否则 `403`：

  - `POST /api/employees`、`PUT/DELETE /api/employees/:id`
  - `POST /api/departments`、`PUT/DELETE /api/departments/:id`
  - `POST /api/positions`、`PUT/DELETE /api/positions/:id`
  - `POST /api/invitations`、`POST /api/invitations/:id/cancel|resend`
  - `POST /api/auth/reset-password/request`
  - `POST/PUT /api/system-settings`

### 3.7 下游安全头（请求签名）

鉴权后网关将用户上下文**签名**后透传，下游只信任签名后的上下文：

- `x-user-context`: `base64url(JSON(userContext))`
- `x-user-signature`: `HMAC_SHA256(x-user-context, INTERNAL_CONTEXT_SECRET)`
- `x-project-api-key-context`：Project API Key 场景附加
- `x-agent-api-key-context`：Agent API Key 透传场景附加

## 4. 操作日志

`recordOperationLog` 对**非 GET** 请求记录操作日志（不阻塞主链路，失败仅告警）：

- 跳过：`GET`、`/api/operation-logs` 自身、无 `userContext.employeeId`、非人工员工。
- 敏感字段脱敏（`password / secret / token / authorization / cookie / api-key`），body/query 深度截断。
- 记录：`humanEmployeeId`、`action`、`httpMethod`、`statusCode`、`requestId`、`ip`、`sourceService`、`durationMs` 等。

## 5. 注意事项

- 业务接口定义见各服务文档，不在 Gateway 文档重复维护。
- 若新增服务或路由，需同时更新本文件与 `docs/architecture/MICROSERVICES_MIGRATION.md`。
