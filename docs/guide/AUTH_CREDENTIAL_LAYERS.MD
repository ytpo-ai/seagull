# AUTH_CREDENTIAL_LAYERS（鉴权凭证三层模型）

> 本文梳理 Seagull 后端的鉴权/凭证体系：以「人 / Bot / 项目」三个层面划分，说明各凭证的定位、分层语义与当前可调用的接口能力。
>
> ⚠️ 现状快照：第 4 节「接口能力清单」复述当前代码行为，可能滞后于实现，**以代码为准**；第 1~3 节的凭证模型、前缀与分层语义属稳定约定。

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `AUTH_CREDENTIAL_LAYERS` |
| 文档类型 | 稳定项目知识 |
| Agent Name | dsh |
| Agent Session | session-6889ed7c-1599-4eed-b8c1-76fbc92b287b |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

---

## 1. 三层鉴权模型

| 层 | 凭证 | 前缀 | 解析出的身份 | 一句话定位 |
|---|---|---|---|---|
| **项目层** | Project Key | `sk-proj-*` | `projectId` + 可访问 agent 白名单 | 以「某个项目」的名义访问项目下资源 |
| **人层** | ① 登录 JWT（交互）② Connector Key | `sk-connector-*` | `employeeId`（+ `clientId`） | 以「某个员工」的名义工作（Web UI / Rock 工作台） |
| **Bot 层** | Bot/Agent Key | `sk-agent-*` | `agentId` | 以「某个 bot 角色」执行 LLM / 上报事件 |

### 1.1 分层语义（稳定约定）

- `sk-proj-`：项目级网关认证（Gateway 层）。
- `sk-connector-`：员工级（Rock 工作台客户端），解析到 `employeeId`。
- `sk-agent-`：agent 级（bot），解析到 `agentId`。

三套 key 互不混用，明文只在生成时返回一次。存储口径（2026-11-28 更新，PLAN-0276）：**bot key（`sk-agent-*`）已改为 AES-256-GCM 可逆加密**（`keyCiphertext` + `keyFingerprint` 查表，REQ-0166，供内部 runtime 出示），**project key（`sk-proj-*`）与 connector key（`sk-connector-*`）仍为 sha256 单向哈希**。注意与 LLM 渠道的 **Provider API Key**（`api_keys` 集合，AES-256-GCM 可逆加密，用于调 OpenAI/Anthropic 等上游）区分——后者不属本三层模型。

---

## 2. 各层凭证设计

### 2.1 项目层 —— Project Key

- **Schema**：`project_api_keys`（`projectId`、`name`、`keyHash`、`keyPrefix`、`agentIds[]` 可访问 agent 白名单、`isActive`、`lastUsedAt`）。
- **生成**：`sk-proj-` + 随机 hex，sha256 存哈希，明文仅返回一次。
- **鉴权入口**：Gateway `GatewayAuthGuard`，token 以 `sk-proj-` 开头 → 查表 → 注入 `role=project-api-key` 与 `projectApiKeyContext={projectId, allowedAgentIds, keyId, keyName}`，随 `x-project-api-key-context` 头转发下游。
- **范围语义**：`agentIds` 为空 = 项目下全部 agent；非空 = 白名单。

### 2.2 人层 —— Connector Key（Rock 客户端，员工级）

- **Schema**：`connector_clients`（`clientId` 唯一、`employeeId`、`keyHash`、`keyPrefix`、`name`、`isActive`、`lastSeenAt`、`ipAddress`、`lastHeartbeatAt`）。
- **生成**：`clientId` = 随机 hex；key = `sk-connector-` + 随机 hex；一个 `clientId` 绑定一个 `employeeId`。
- **鉴权**：`resolveClientByKey` → `{ clientId, employeeId }`。
- **用途**：Rock 工作台的中转 LLM、事件上报、心跳/工具状态、任务网关。
- **同层另一凭证**：登录 JWT（邮箱+密码 → HS256 JWT，claims `{employeeId,email}`），供人在 Web UI 交互使用，走 Gateway；与 Connector Key（机器身份，走 `/v1/*`）互补。

### 2.3 Bot 层 —— Bot/Agent Key

- **Schema**：`agent_api_keys`（`agentId`、`keyFingerprint`（sha256 查表，唯一）、`keyCiphertext`（AES-256-GCM 可逆密文）、`keyPrefix`、`name`、`isActive`、`expiresAt`、`lastUsedAt`、`rotatedFromKeyId`）。
- **生成/轮换/吊销**：`sk-agent-` + 随机 hex；`generate`/`rotate`/`revoke`/`list`；明文恢复 `getKeyPlaintext`（仅受信内部服务，REQ-0166）。
- **鉴权**：`resolveAgentByKey` → `{ agentId, keyId }`（按 `keyFingerprint` 查表）。
- **用途**：外部 agent 工具「以某 bot 角色」零改造接入 LLM Proxy 与 Connector SPI；内部 runtime 走 HTTP 网关工具调用时出示（REQ-0169）。
- **工具执行鉴权（2026-12-15 收敛）**：旧的「Agent Tool 凭证」（`ak_live_*`+`as_live_*` → 换短期 JWT）已被 [PLAN-0276](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) 全链路删除（REQ-0170）。工具执行（`POST /api/tools/:id/execute`、MCP `tools/call`）**只接受 bot key（`sk-agent-*`）**；project key（`sk-proj-*`）与内部 HMAC 上下文（`x-user-context`）均被拒绝。
- **环境变量清理**：`TOOLS_AUTH_MODE`、`AGENT_TOOLS_JWT_*`、`TOOLS_AUTH_STRICT_PERMISSIONS`、`LS_JWT_SECRET` 均已从 Seagull 后端移除。工具分配校验恒开启（`builtinForAllBots` 例外），`ToolExecutionService` 入口要求 `agent-api-key` + `keyId` 且 agent 必须 active。`LS_JWT_SECRET` 不再被 Seagull 读取（LifeScript 外部接入已改用 Project Key；LifeScript 自身后端仍使用同名变量签验自己的 session token）。

---

## 3. 网关路由与鉴权挂载（约定）

| 通道 | 鉴权 | 说明 |
|---|---|---|
| `/api/*` | `GatewayAuthGuard`（登录 JWT / Project Key / Bot Key） | 交互 UI 与项目级访问；工具执行 `/api/tools/:id/execute` **只接受 bot key（`sk-agent-*`）**（agents 侧 `AgentToolAuthGuard` 二次校验，project key / 内部上下文拒绝）；按目标前缀转发到 legacy 或 agents 服务 |
| `/v1/*` | 不经过网关鉴权，由 agents 服务内各自鉴权 | 外部接入：Bot Key（`/v1/chat/completions`、`/v1/connectors/sessions` 等）或 Connector Key（`/v1/bots/*`、`/v1/connectors/*`） |

---

## 4. 接口能力清单（现状快照，以代码为准）

### 4.1 Project Key（项目层）

| 接口 | 现状 |
|---|---|
| `GET /api/agents`（列表） | ✅ 按 `allowedAgentIds`（非空时）或 `projectId` 过滤 |
| `GET /api/agents/active` | ✅ 同上 |
| `GET /api/projects` 等项目 CRUD、agent 分配、key 管理 | ❌ 因 `employeeId=proj-key:<id>` 不在 `adminIds` 被拒（403），无项目写权限 |
| 其它 `/api/*` | ⚠️ 能过网关，但目前无项目 key 细粒度边界（未收紧，非设计能力） |
| `POST /api/tools/:id/execute` / `POST /api/v1/mcp` | ❌ 工具执行与 MCP 只接受 bot key，project key 调用返回 401 |

> 结论：Project Key 当前实际生效的是「按范围查项目下 agent」的只读能力。

### 4.2 Connector Key（人层 / Rock 工作台）

**A. LLM 中转（URL `agentBotId` 定位 bot，员工需有该 bot 认领/所有权）**

| 接口 | 作用 |
|---|---|
| `POST /v1/bots/:agentBotId/chat/completions` | OpenAI 兼容对话 |
| `POST /v1/bots/:agentBotId/responses` | Responses API |
| `POST /v1/bots/:agentBotId/messages` | Anthropic Messages API |
| `GET /v1/bots/:agentBotId/skills/:slug` | 专属助理 skill 全文 |

**B. 客户端身份 / 状态上报（key 强鉴权）**

| 接口 | 作用 |
|---|---|
| `POST /v1/connectors/clients/register` | 注册客户端（下发 key） |
| `POST /v1/connectors/clients/resolve` | 用 key 解析员工身份 |
| `POST /v1/connectors/heartbeat` | 心跳（在线/来源 IP） |
| `POST /v1/connectors/tool-status` | 上报外部工具服务状态 |
| `POST /v1/connectors/report` | 上报执行事件（认领校验后路由） |

**C. 任务网关 / 会话（员工维度）**

| 接口 | 作用 |
|---|---|
| `GET /v1/connectors/gateway/tasks?employeeId=` | 拉取待办任务 |
| `GET /v1/connectors/gateway/projects?employeeId=` | 拉取员工可见项目 |
| `GET /v1/connectors/gateway/tasks/:id/skills` | 任务关联 skill 详情 |
| `POST /v1/connectors/gateway/tasks/:id/run` / `submit` / `continue` / `review` | 执行/提交/打回/验收任务 |
| `POST /v1/connectors/gateway/sessions` | 注册 Rock 的 DSH 会话（sessionId→bot+taskId） |

> 注：`/v1/connectors/claims`（bot 认领/释放/交接）同属 `/v1` 通道，但当前为 v1 兼容、用 body 的 `employeeId`，非 key 强鉴权。

### 4.3 Bot Key（Bot/Agent 层）

| 接口 | 作用 |
|---|---|
| `POST /v1/chat/completions` | LLM Proxy（OpenAI 兼容） |
| `POST /v1/responses` | LLM Proxy（Responses 变体） |
| `POST /v1/connectors/sessions` | 创建「绑定角色」会话 |
| `GET /v1/connectors/sessions/:id/context` | 拉取角色上下文 |
| `POST /v1/connectors/sessions/:id/complete` | 结束会话 |
| `POST /v1/connectors/sessions/:id/events` | 上报执行事件 |

> Bot Key 的管理接口（生成/轮换/吊销）走登录 JWT，非 Bot Key 自身：`POST/GET/DELETE /api/agents/:agentId/api-keys`。
>
> 新增（PLAN-0276，REQ-0167/0168）：`POST /api/tools/:id/execute` 经网关支持 bot key（`sk-agent-*`，透传 agents 解析）。内部 runtime 亦走此路径（REQ-0169）。2026-12-15 起 project key 分支与内部 HMAC 上下文分支已移除，只接受 bot key。
