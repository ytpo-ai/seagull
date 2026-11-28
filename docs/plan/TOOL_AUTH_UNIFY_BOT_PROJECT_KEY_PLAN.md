# Plan: 工具鉴权统一（bot key + project key 双凭证）与项目权限模型

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0276 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（跨 [AGENT_TOOL](../feature/AGENT_TOOL.md) / 项目管理） |
| 需求管理 ID |  |
| 所属项目 |  |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-28 |

## 2. 背景

工具调用当前存在 4 条鉴权路径，口径割裂：

1. 内部 agent loop **进程内直调** `toolService.executeTool()`（无凭证，内存 agentId + executionContext）；
2. 外部 HTTP `/api/tools/:id/execute` + **`ak_live/as_live` → JWT**（Agent Tool 凭证，HS256）；
3. 外部 HTTP + **project key**（`sk-proj-*`，网关注入 `projectApiKeyContext`，但工具 guard 尚无 project-key 分支，半接通）；
4. 内部跨服务 **HMAC 签名 `x-user-context`**（`INTERNAL_CONTEXT_SECRET`，`InternalApiClient` 签名）。

同时，`sk-agent-*` / `sk-proj-*` / `ak_live/as_live` 三类 key 均存储为**单向哈希（sha256/HMAC），明文只返回一次、不可反解**——内部 runtime 无法在运行时取回明文 key 以出示。

目标是把工具调用鉴权**收敛为两条外部凭证**：**bot key（`sk-agent-*`，首选）** 与 **project key（`sk-proj-*`，未接入 Rock 的 agent 的备选）**，废除进程内直调信任、工具链 HMAC 签名、`ak_live/as_live`→JWT 三套旧机制。为支撑 bot key 授权，补齐「项目成员 + bot 项目角色 + 绑定约束」数据模型。

## 3. 目标

1. 网关对外工具调用支持 **`sk-agent-*`（bot）** 与 **`sk-proj-*`（project）** 双凭证，bot key 首选、project key 备选。
2. 内部 agent runtime 也**物理走 HTTP 网关**并出示 bot key（`sk-agent-*` 改为 AES-256-GCM 可逆，供内部取明文）。
3. 删除 `ak_live/as_live` → JWT 全链路；仅工具执行链内的 HMAC 删除，跨服务 API 的 HMAC 暂保留。
4. 项目内可添加成员、添加 bot 并设管理/非管理角色；bot 项目独占，只能被本项目成员认领/绑定。
5. 新增任务管理工具 `task.create / list / get / update-status`（REQ-0173），供管理 bot 经统一鉴权调用。
6. Rock 部署 bot 时**不主动部署 MCP**，点击部署按钮后弹窗询问是否部署 bot MCP 工具。

## 4. 执行步骤

1. [x] 项目权限模型：`memberIds` + bot 独占 `projectId` + `projectRole` + 绑定约束（REQ-0165）
2. [x] `sk-agent-*` 改 AES-256-GCM + 内部取明文 + 存量重签（REQ-0166）
3. [x] 网关 bot/project 双 key 鉴权分支（REQ-0167）
4. [x] 工具执行鉴权统一（删 JWT 分支 / 工具链 HMAC 豁免 / authorize 统一）（REQ-0168）
5. [x] 内部 runtime 工具调用改走 HTTP 网关 + bot key（REQ-0169）
6. [x] 删除 `ak_live/as_live` 全链路（REQ-0170）
7. [x] 新增任务管理工具 create/list/get/update-status（REQ-0173）
8. [x] Rock 部署弹窗（不主动部署 MCP）（REQ-0171）
9. [x] 工具相关文档弃用标记（REQ-0172）

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0165 | 项目权限模型（成员 + bot 角色 + 绑定约束） | [链接](../requirement/REQ-0165_PROJECT_MEMBER_BOT_ROLE.md) | done |
| REQ-0166 | `sk-agent-*` AES-256-GCM 改造 + 明文恢复 | [链接](../requirement/REQ-0166_AGENT_KEY_AES.md) | done |
| REQ-0167 | 网关 bot/project 双 key 鉴权分支 | [链接](../requirement/REQ-0167_GATEWAY_BOT_PROJECT_KEY.md) | done |
| REQ-0168 | 工具执行鉴权统一（删 JWT / 工具链 HMAC 豁免） | [链接](../requirement/REQ-0168_TOOL_EXEC_AUTH_UNIFY.md) | done |
| REQ-0169 | 内部 runtime 工具调用改走 HTTP 网关 + bot key | [链接](../requirement/REQ-0169_INTERNAL_RUNTIME_HTTP.md) | done |
| REQ-0170 | 删除 `ak_live/as_live` 全链路 | [链接](../requirement/REQ-0170_REMOVE_AGENT_TOOL_JWT.md) | done |
| REQ-0171 | Rock 部署弹窗（不主动部署 MCP） | [链接](../requirement/REQ-0171_ROCK_DEPLOY_MCP_DIALOG.md) | done |
| REQ-0172 | 工具相关文档弃用标记 | [链接](../requirement/REQ-0172_TOOL_DOCS_DEPRECATE.md) | done |
| REQ-0173 | 任务管理工具（create/list/get/update-status） | [链接](../requirement/REQ-0173_TASK_MANAGEMENT_TOOLS.md) | done |

## 6. 关键影响点

- **后端**：`gateway`（鉴权 guard + proxy）、`apps/agents`（agent-api-key、agent-tool-auth、tool-execution、agent-executor、middleware）、`src`（project schema、projects service）。
- **前端**：项目页（添加成员 / 添加 bot / 设置角色）。
- **数据库**：`agent_api_keys`（`keyHash`→`keyCiphertext`+查表指纹）、`project`（新增 `memberIds`）、`agent`（新增 `projectRole`）、删除 `agent_tool_credential` / `agent_tool_token_revocation`。
- **API**：`/api/tools/:id/execute`（鉴权模型变更）、`/api/tools/auth/*`（删除）、网关 `sk-agent-*` 分支（新增）。
- **文档**：`AUTH_CREDENTIAL_LAYERS.MD`、工具相关 feature/technical/guide 文档弃用标记。

## 7. 风险与依赖

1. **安全降级**：`sk-agent-*` 从 sha256 → AES 可逆，明文可被反解；须复用 `EncryptionUtil` + 独立加密密钥 + 解密端点访问控制 + 审计。
2. **存量 `sk-agent-*` 全部失效**：sha256 不可反解，迁移必须重签并通知使用方（含 `/v1/chat/completions` 现有外部 agent）。
3. **`resolveAgentByKey` 是共用路径**：`/v1/chat/completions`（LLM 代理）也在用，AES 改造不能回归。
4. **自环 + 延迟**：agents → gateway → agents 的 HTTP 自环，需验证连通性、无死锁、每轮 tool-call 新增网络延迟是否可接受。
5. **调用点盘点不全**：`toolService.executeTool` 不止 agent-executor 一处，漏迁会让部分内部路径仍走旧鉴权。
6. **AES-GCM 随机 IV 不可比**：鉴权查表仍需确定性指纹（sha256 或 keyed-HMAC），否则每次鉴权需遍历解密比对。

## 8. 备注

- **内部 runtime 的「MCP 接入」整体产品设计**（像 dsh/opencode 接 MCP 一样可经 UI 配置）作为**独立后续 plan** 处理，不纳入本 plan 实施步骤。
- 网关解析 `sk-agent-*` 采用**透传给 agents 解析**（复用 `resolveAgentByKey`），网关不新增 DB 模型。

## 9. 开发支持细节（新 session 执行开发时的代码地图）

> 本节把已探查的现状与决策固化下来，供后续开发 session 直接照做，不必重复扫描代码。

### 9.1 现状鉴权路径（4 条，精确落点）

| # | 路径 | 凭证 | 落点 |
|---|---|---|---|
| 1 | 内部 agent loop **进程内直调** | 无（内存 agentId） | `apps/agents/src/modules/agents/agent-executor.service.ts:1823` `toolService.executeTool(...)` → `tools/tool.service.ts:69` → `tools/tool-execution.service.ts:45` |
| 2 | 外部 HTTP + **Agent Tool JWT** | `ak_live/as_live` → HS256 | `tools/tool.controller.ts:151` + `tools/agent-tool-auth.guard.ts` + `tools/agent-tool-auth.service.ts` |
| 3 | 外部 HTTP + **project key** | `sk-proj-*` | `apps/gateway/src/gateway-auth.guard.ts:69-124`（`authenticateByProjectApiKey`）+ `gateway-proxy.service.ts:273`（转发 `x-project-api-key-context`）+ `apps/agents/src/security/internal-context.middleware.ts:72-79`（解码）。**缺口**：`agent-tool-auth.guard.ts` 无 project-key 分支 |
| 4 | 内部跨服务 **HMAC** | `INTERNAL_CONTEXT_SECRET` | `tools/internal-api-client.service.ts:20-41` `buildSignedHeaders` + `libs/auth/src/context-signature.util.ts` + `internal-context.middleware.ts:57-69`（验证） |

### 9.2 关键 schema 现状

| schema | 文件 | 关键字段 |
|---|---|---|
| agent_api_keys | `apps/agents/src/schemas/agent-api-key.schema.ts` | `agentId` + `keyHash`(sha256) + `keyPrefix` + `name` + `isActive` + `expiresAt` + `lastUsedAt` + `rotatedFromKeyId` |
| project_api_keys | `src/shared/schemas/project-api-key.schema.ts` | `projectId` + `name` + `keyHash`(sha256) + `keyPrefix` + `agentIds[]` + `isActive` + `lastUsedAt` |
| agent | `apps/agents/src/schemas/agent.schema.ts` | `projectId?`(单值，空=全局) + `tier` + `tools[]` + `permissions[]` + `isActive` + `roleId`；**无 projectRole** |
| project | `src/shared/schemas/project.schema.ts` | `name` + `slug` + `description` + `localDirectory` + `adminIds[]` + `isActive` + `externalLink`；**无 memberIds** |
| agent_tool_credential | `apps/agents/src/schemas/agent-tool-credential.schema.ts` | `ak_live/as_live`（REQ-0170 删除） |
| agent_tool_token_revocation | `apps/agents/src/schemas/agent-tool-token-revocation.schema.ts` | JWT 吊销（REQ-0170 删除） |

### 9.3 数据模型变更总表

| 集合/实体 | 变更 |
|---|---|
| `agent_api_keys` | `keyHash` → `keyCiphertext`(AES-256-GCM) + `keyFingerprint`(sha256 / keyed-HMAC，查表用) |
| `agents` | + `projectRole: 'manager' \| 'member'`；`projectId` 语义收紧为独占 |
| `projects` | + `memberIds: string[]`（`adminIds` 为成员内管理员） |
| `agent_tool_credentials` | 删除（REQ-0170） |
| `agent_tool_token_revocations` | 删除（REQ-0170） |

### 9.4 工具目录现状（20 个，orchestration/requirement 已下线）

- 唯一真相：`apps/agents/src/modules/tools/builtin-tool-catalog.ts`（20 个 `BUILTIN_TOOLS`）+ `builtin-tool-definitions.ts`（TOOL_ID 常量）。
- dispatcher：`tool-execution-dispatcher.service.ts:49-93` 的 switch。
- 已下线清单：`scripts/seed/builtin-tool-seed.ts` 的 `TOOL_IDS_TO_PURGE_ON_SYNC`（`orchestration.*`、`requirement.*`、代码阅读/智能工程类）。
- 免授权：仅 `inner-message.create`、`tool-schema.get` 两个（`AUTH_FREE_TOOL_IDS`）。
- 授权链：`tool-execution.service.ts:161 authorizeToolExecution`（enabled → whitelist `agent.tools` → scope → `requiredPermissions` → tier 拦截）。

### 9.5 已定决策（默认值）

| 决策点 | 结论 |
|---|---|
| 网关解析 `sk-agent-*` | **透传**给 agents 解析（复用 `resolveAgentByKey`），网关不挂 DB 模型 |
| 内部 runtime HTTP 目标 | **网关(3100)**；延迟不可接受再退化「直连 agents 的同一鉴权端点」 |
| bot/project key 优先级 | bot key 首选 / project key 备选（**接入约定**，非代码优先级；网关只做前缀分派） |
| HMAC 删除范围 | 仅工具执行链；跨服务 API（meetings/projects/inner-messages/connector）保留 |
| AES 存储 | `keyCiphertext`(恢复) + `keyFingerprint`(查表) 双字段（AES-GCM 随机 IV 不可比） |

### 9.6 内部 runtime 调用点盘点指引

- 全量 grep `toolService.executeTool`（`apps/agents/src`）逐处迁移，重点：`agent-executor.service.ts`、`AgentTaskWorker`、编排、meeting 等。
- 迁移后统一走网关 `POST /api/tools/:id/execute` + Bearer `sk-agent-*`；运行时取明文走 REQ-0166 `getKeyPlaintext(agentId, keyId)`。

### 9.7 任务工具（REQ-0173）落点

- work-queue 能力：`apps/agents/src/modules/work-queue/work-queue.service.ts`（`create/list/claim/assign/handoff/accept/reject/sweepStalled`）。
- 新增：`builtin-tool-definitions.ts` 加 `TOOL_ID__TASK_*`；`builtin-tool-catalog.ts` 加 4 条；`tools/builtin/task-tool-handler.service.ts`（注入 `WorkQueueService`）；`tool-execution-dispatcher.service.ts` switch 加 4 case。
- 命名：`builtin.sys-mg.mcp.task.create / list / get / update-status`。
- `requiredPermissions` 建议：`task_write` / `task_read`。
