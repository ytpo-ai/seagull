# Seagull MCP Server 技术契约（SEAGULL_MCP_SERVER_CONTRACT）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | SEAGULL_MCP_SERVER_CONTRACT（文件名即标识） |
| 关联 Requirement | [REQ-0174](../requirement/REQ-0174_SEAGULL_MCP_SERVER.md)、[REQ-0175](../requirement/REQ-0175_ROCK_DEPLOY_MCP_CONFIG.md) |
| 关联 Plan | [SEAGULL_MCP_SERVER_PLAN](../plan/SEAGULL_MCP_SERVER_PLAN.md) |
| Agent Name | dsh |
| Agent Session | session-46ff1bda-03f9-4bcc-b209-eee470402b77 |
| 状态 | draft |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

---

## 1. 背景与目标

REQ-0171 只做了「部署弹窗询问是否部署 MCP、默认不勾选」的**半截**：`deployMcp=true` 时，Rock 专属助理（走部署 skill 的 LLM agent）**不知道怎么写外部工具的 MCP 配置**。根因有二：

1. `rock-config-{dsh,opencode,codex}.md` 三个 skill 只教「写 LLM provider」，没有「写 MCP server 配置」步骤。
2. Seagull 后端目前没有真 MCP server 端点（gateway 只代理 `/api/*`、`/v1/*` 的 LLM/工具 REST，没有 streamable-http / SSE 的 MCP 协议端点）。

本契约定义：**外部 agent（dsh / opencode / codex）通过标准 MCP（Streamable HTTP / JSON-RPC 2.0）连到 Seagull 的一个 MCP 端点**，该端点**内部复用现有工具执行链路**（`POST /api/tools/:id/execute` → `ToolExecutionService.executeTool` → dispatcher → `authorizeToolExecution`），鉴权用 **bot key（`sk-agent-*`）与 project key（`sk-proj-*`）双凭证**（统一鉴权已完成，见 REQ-0167/0168）。

- **bot key**（1:1 映射单 agent）：`tools/list` 返回该 agent 的工具，`tools/call` 直接以该 agent 执行。
- **project key**（多 agent 范围，无需连接时指定 agent）：`tools/list` 返回项目内允许 agent 的**工具并集**，`tools/call` 通过 `arguments` 的保留键 `agentId` 指定以哪个 agent 执行（见 §5.1.2）。

设计原则：**最小实现**——只做 `initialize` / `tools/list` / `tools/call` 三个 JSON-RPC 方法，纯 JSON 响应起步（不做 SSE 流式、不做 resources/prompts、不做分页游标、不做 batch）。

---

## 2. 架构设计

```
外部 agent（dsh/opencode/codex）
   │  MCP Streamable HTTP（JSON-RPC 2.0）
   │  POST /api/v1/mcp   +  Authorization: Bearer sk-agent-* | sk-proj-*
   ▼
Seagull gateway（:3000）
   │  GatewayAuthGuard：sk-agent-* 透传（不解析）；sk-proj-* 解析并转发 x-project-api-key-context
   │  gateway-proxy：/api/* → agents 服务（/api/v1/mcp）
   ▼
apps/agents（:3002）  McpController @Controller('v1/mcp')
   │  1) 鉴权：sk-agent-* → resolveAgentByKey → { agentId, keyId }
   │            sk-proj-* → 解码 x-project-api-key-context → { projectId, allowedAgentIds, keyId }
   │  2) initialize / tools/list / tools/call
   ▼
tools/list（bot key）  → AgentRoleService.getAllowedToolIds(agent) → getToolsByIds → { name, description, inputSchema }
tools/list（project key）→ 解析允许 agent 集合 → 并集 agent.tools ∪ AUTH_FREE_TOOL_IDS → 去重 → getToolsByIds
tools/call → ToolExecutionService.executeTool(name, agentId, arguments, undefined, { auth: { mode, keyId, projectId, allowedAgentIds } })
```

**关键复用点（零新链路）**

| 能力 | 复用 | 落点 |
|---|---|---|
| bot key → agentId | `AgentApiKeyService.resolveAgentByKey` | `modules/agent-api-keys/agent-api-key.service.ts` |
| 授权工具集合 | `agent.tools ∪ AUTH_FREE_TOOL_IDS` | `AgentRoleService.getAllowedToolIds`（`modules/agents/agent-role.service.ts:328`）+ `builtin-tool-catalog.ts` `AUTH_FREE_TOOL_IDS` |
| 工具 schema | `normalizeToolInputSchema(inputSchema, implementation.parameters)` | `ToolRegistryService.getToolInputContract`（`modules/tools/tool-registry.service.ts:484`） |
| 工具执行 + 鉴权 | `ToolExecutionService.executeTool` → `authorizeToolExecution` | `modules/tools/tool-execution.service.ts` |
| connector key → employee | `ConnectorClientService.resolveClientByKey` | `modules/connectors/connector-client/connector-client.service.ts` |
| bot 所有权校验 | `SeatClaimService.listEmployeeBotIds` | `modules/connectors/seat-claim/seat-claim.service.ts:222` |

---

## 3. Schema / DTO

### 3.1 MCP 工具条目（`tools/list` 返回）

```jsonc
{
  "name": "builtin.sys-mg.mcp.task.create",   // = canonicalId || id（含 `.`/`-`，见 §6.1）
  "description": "创建任务……",
  "inputSchema": {                            // JSON Schema object
    "type": "object",
    "properties": { /* ... */ },
    "required": [ /* ... */ ],
    "additionalProperties": false
  }
}
```

- `name` 用 `canonicalId || id`（工具执行链的 `resolvedCanonicalToolId` 同源），保证 `tools/call` 能原样回查。
- `inputSchema` 由 `normalizeToolInputSchema` 归一化：显式 JSON-Schema（有 `properties`/`required`/`additionalProperties`）直接用；否则把 `{ param: 'string' }` 简写转 `{ type: 'object', properties: { param: { type: 'string' } }, required: [] }`。

### 3.2 JSON-RPC 信封

```jsonc
// 请求
{ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "...", "arguments": {} } }
// 成功响应
{ "jsonrpc": "2.0", "id": 1, "result": { "content": [ { "type": "text", "text": "..." } ], "isError": false } }
// 协议级错误
{ "jsonrpc": "2.0", "id": 1, "error": { "code": -32602, "message": "Invalid params" } }
```

### 3.3 `tools/call` 结果映射

- 成功：`result = { content: [ { type: 'text', text: JSON.stringify(execution.result) } ], isError: false }`。
  - `execution.result` 已是 `ToolExecutionService.normalizeToolResult` 的 `{ success, traceId, data }`（已 `sanitizeToolOutput` 脱敏），直接序列化。
- 工具级失败（tool not found / disabled / not assigned / permission / timeout …）：**不抛 JSON-RPC error**，而是 `result = { content: [ { type: 'text', text: <error.message> } ], isError: true }`。
- 仅**协议级**错误走 JSON-RPC `error`：`unknown method`（-32601）、`invalid params`（-32602）、内部未捕获异常（-32603）。

---

## 4. 关键流程 / 时序

### 4.1 tools/call

```
MCP client → POST /api/v1/mcp { method: "tools/call", params: { name, arguments } }
  → McpController：resolveAgentByKey(Bearer) → { agentId, keyId }
  → 加载 agent（id, isActive）；inactive → 401
  → McpService.call(agentId, name, arguments)
       → ToolExecutionService.executeTool(name, agentId, arguments, undefined,
            { auth: { mode: 'agent-api-key', keyId } })
           → getTool(name)（id | canonicalId）
           → authorizeToolExecution（enabled → agent active → assigned 校验 → scope → requiredPermissions）
           → dispatcher.executeToolImplementation(...)
  → 返回 CallToolResult（isError 按执行结果）
```

### 4.2 bot key 供应（deployMcp=true 时）

```
Rock 专属助理（部署流 launchDeploy）
  → deployMcp=true 时：
     Rock 后端 POST {record.baseUrl}/v1/bots/{agentBotId}/mcp-key
        Authorization: Bearer {record.key}   // sk-connector-*
  → McpKeyController（connector 鉴权）
       → resolveClientByKey → { clientId, employeeId }
       → seatClaimService.listEmployeeBotIds(employeeId) 必须包含 agentBotId，否则 403
       → AgentApiKeyService.getRuntimeKeyPlaintext(agentBotId) → { keyId, plaintext }（有则取最近 active 有密文 key，无则签发）
  → 返回 { agentBotId, keyId, apiKey }
  → Rock 构造 mcp = { mcpUrl: `${record.baseUrl}/api/v1/mcp`, mcpApiKey: apiKey }
  → 注入 deployPrompt 的清单 JSON
  → skill 把 mcpUrl + mcpApiKey 写进三端 MCP 配置
```

---

## 5. 接口契约

### 5.1 MCP 端点（对外）

| 项 | 值 |
|---|---|
| 方法/路径 | `POST /api/v1/mcp`（agents 服务 `@Controller('v1/mcp')` → `/api/v1/mcp`；网关 `GatewayController`（`/api/*`）走 `GatewayAuthGuard`，`resolveTarget` 需新增 `/api/v1/mcp` → agents） |
| 协议 | MCP Streamable HTTP / JSON-RPC 2.0（`Accept: application/json, text/event-stream`，本版仅回 `application/json`） |
| 鉴权 | `Authorization: Bearer sk-agent-*`（→ `resolveAgentByKey` → agentId，agent 必须 `isActive`）或 `sk-proj-*`（→ 网关解析 `x-project-api-key-context` → `{ projectId, allowedAgentIds, keyId }`） |
| 支持方法 | `initialize` / `tools/list` / `tools/call` |
| 不支持 | batch（数组请求）、notifications、`tools/list` 分页游标、`resources/*`、`prompts/*`、SSE 流式（后续） |

`initialize` 协商：`params.protocolVersion` ∈ `{2024-11-05, 2025-03-26, 2025-06-18}` 时回显该版本；否则回 `2024-11-05`。`capabilities: { tools: {} }`。

#### 5.1.1 bot key（`sk-agent-*`）语义

- 单 agent：`resolveAgentByKey` → agentId；agent `isActive` 必须为 true。
- `tools/list`：`agent.tools ∪ AUTH_FREE_TOOL_IDS`（enabled 工具）。
- `tools/call`：`executeTool(name, agentId, arguments, undefined, { auth: { mode: 'agent-api-key', keyId } })`。

#### 5.1.2 project key（`sk-proj-*`）语义

- 多 agent 范围，连接时**不**指定 agent；identity 来自网关转发的 `x-project-api-key-context`（base64url JSON，与 `/api/tools/:id/execute` 同信任模型，agents 侧不重新解析 `sk-proj-*`）。
- **允许 agent 集合**：`allowedAgentIds` 非空 → 该白名单；空 → 项目全部 agent（`agent.projectId === projectId`）。
- `tools/list`：这些 agent 的 `agent.tools` **并集** ∪ `AUTH_FREE_TOOL_IDS`，按 `canonicalId` 去重、仅 enabled。
- `tools/call`：`arguments` 保留键 **`agentId`** 指定目标 agent（必填）。服务端先剥离 `agentId` 再作工具参数校验；若工具自身 `inputSchema` 声明了 `agentId` 字段，则把同一值重新注入工具参数。鉴权走 project-key 语义：`agent.projectId === projectId` 且（白名单非空时）agent ∈ `allowedAgentIds`。
- 执行：`executeTool(name, agentId, argumentsWithoutAgentId, undefined, { auth: { mode: 'project-api-key', projectId, allowedAgentIds, keyId } })`。

### 5.2 bot key 供应端点（connector 鉴权）

| 项 | 值 |
|---|---|
| 方法/路径 | `POST /v1/bots/:agentBotId/mcp-key` |
| 鉴权 | `Authorization: Bearer sk-connector-*` → `resolveClientByKey` → `{ clientId, employeeId }` |
| 所有权 | `seatClaimService.listEmployeeBotIds(employeeId)` 必须包含 `:agentBotId`（认领 ∪ 专属助理 ∪ AI proxy），否则 403 |
| 响应 | `{ agentBotId, keyId, apiKey }`（`apiKey` = bot key 明文，仅本次返回） |
| 语义 | 「有则取、无则签」：复用 `getRuntimeKeyPlaintext(agentBotId)`；建议新增可选 `name` 参数把签发的 key 命名为 `mcp-deploy`（区别于 `runtime-internal`） |

`mcpUrl` 不由本端点返回，由 Rock 用 `record.baseUrl + '/api/v1/mcp'` 构造（避免 host 头伪造 / 公网地址不确定问题）。

### 5.3 三端 MCP 配置（deploy skill 写入）

> opencode / codex 的字段名以目标工具官方配置参考为准，实施时用真实客户端校验一次再固化进 skill。

**dsh**（`~/.dsh/profiles/<profile>/cordis.patch.yml`，新增 `@deepseek-ai/dsh-mcp-client` 行；bot key 走 env 引用，不落文件）：

```yaml
- id: mcp-seagull-{agentBotId}
  name: '@deepseek-ai/dsh-mcp-client'
  config:
    serverName: seagull-{agentBotId}
    transport: streamable-http
    url: {mcpUrl}
    headers:
      Authorization: !!js '`Bearer ${process.env.{MCP_KEY_ENV}}`'
```

- `{MCP_KEY_ENV}` = `ROCK_<AGENTBOTID 大写>_MCP_KEY`，bot key 写进同名环境变量（与 relay key 同一 shell / ecosystem env，**不落 cordis 文件**）。
- 工具名对外呈现为 `mcp__seagull-{agentBotId}__<rawName>`（dsh-mcp-client 的 server-qualified 命名）。

**opencode**（`~/.config/opencode/opencode.json`，`mcp` 键下追加）：

```jsonc
"mcp": {
  "seagull-{agentBotId}": {
    "type": "remote",
    "url": "{mcpUrl}",
    "headers": { "Authorization": "Bearer {mcpApiKey}" }
  }
}
```

- opencode 若无 env 引用机制则 bot key 明文落盘；skill 需在回报里提示该风险。

**codex**（`~/.codex/config.toml`，`[mcp_servers.<name>]`）：

```toml
[mcp_servers.seagull-{agentBotId}]
url = "{mcpUrl}"
http_headers = { Authorization = "Bearer {mcpApiKey}" }
```

- codex remote MCP 用 `url` + `http_headers`；若确认支持 `env_http_headers` 可改 env 引用（实施时校验，见 `docs/TODO.md` TODO-010 同源结论）。

> **project key 的配置**：部署 skill 写入的是 bot key 配置（见上）；project key 供「未接入 Rock 的 agent」外部自行配置时使用——MCP 服务端配置里把 `Authorization` 填 `Bearer sk-proj-*`，调用时在 `arguments` 里带 `agentId`（见 §5.1.2）。两者共享同一 `/api/v1/mcp` 端点与 `tools/list`/`tools/call` 协议。

---

## 6. 边界与约束

1. **工具名含 `.`/`-`**：`name = canonicalId`（如 `builtin.sys-mg.mcp.task.create`）含点号，超出部分客户端的 `[A-Za-z0-9_-]` 命名习惯。MCP 传输层 `name` 只是字符串，`tools/call` 原样回传即可；dsh 端会做 lossy 归一化（加 hash 后缀）保证唯一。本次不做 `name ↔ canonicalId` 映射表；若未来有严格 charset 的客户端，再引入映射。
2. **bot key 敏感面**：bot key 明文进入 deploy prompt（与现有 relay key 一致）并最终落入 opencode/codex 配置。`mcp-key` 端点必须严格 ownership 校验，防越权签发他人 bot 的 key；`getRuntimeKeyPlaintext` 已有审计日志。
3. **auth 语义一致**：`agent-api-key` 要求 agent `isActive`（与 `authorizeToolExecution` REQ-0168 一致）；`project-api-key` 不强制 active（同 REQ-0168），但 agent 必须属于该 project 且在白名单内。`tools/list` 同样按各自语义校验。
4. **project key 信任模型**：agents 侧不持有 `project_api_keys` 模型，`x-project-api-key-context` 由网关鉴权后签名转发，与 `/api/tools/:id/execute` 同源信任（直接打 agents 服务且伪造该 header 不在防护范围内——内部网络边界负责）。
5. **保留键 `agentId`**：project key 的 `tools/call` 以 `arguments.agentId` 选择目标 agent，执行前剥离；与工具自身 `agentId` 参数的冲突按 §5.1.2 规则（同一值重注入）处理。
6. **纯 JSON 起步**：`tools/call` 可能长耗时（受工具 governance timeout 约束，最长见 `tool-governance`），本版不发 SSE；网关 `resolveTimeoutMs` 对 `/api/v1/mcp` 走默认 30s，必要时后续按 SSE/长轮询放宽。
7. **mcpUrl 可达性**：本地 loopback（`http://127.0.0.1:3000/api/v1/mcp`）仅本机外部 agent 可用；远程需 gateway 公网可达地址（后续按部署形态引入 `SEAGULL_GATEWAY_PUBLIC_URL` 配置）。
8. **不纳入本版**：内部 runtime 的「MCP 接入产品设计」（UI 配置、按 agent preset 挂载）仍为独立后续 plan（PLAN-0276 备注 8 同源）。
