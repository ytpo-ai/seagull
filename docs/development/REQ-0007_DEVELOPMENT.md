# Development: REQ-0007_AGENT_API_KEY（Agent API Key 生命周期）

> 关联 Plan：`docs/plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md` · Requirement：`docs/requirement/REQ-0007_AGENT_API_KEY.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0007_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地 Agent 级长期 API Key 的完整生命周期（D-019），作为 M2 外部 agent 接入的鉴权基座：

- 新增 `agent_api_keys` 集合 + `AgentApiKeyService` + 管理接口。
- 明文 key 仅生成时返回一次，存储为 **sha256 哈希**（校验无需解密，与 `ProjectApiKey` 一致）。
- 前缀 `sk-agent-` 与 Project API Key 的 `sk-proj-` 显式分层。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 存储方式 | sha256 哈希（`createHash('sha256')`），非对称加密——Key 只需校验不需解密，与 `ProjectApiKey.keyHash` 对齐 |
| Key 格式 | `sk-agent-<randomBytes(24).hex>`；`keyPrefix = sk-agent-<前8位>` 供 UI 识别 |
| 分层 | Agent Key（`sk-agent-`）= agent 级代理鉴权；Project Key（`sk-proj-`）= 项目级网关认证，互不替代 |
| 轮换 | `rotate` = 旧 key 置 `isActive=false` + 生成新 key + `rotatedFromKeyId` 溯源 |
| 过期 | `expiresAt`（可选）；校验时 `expiresAt <= now` 视为无效 |

## 3. 实现改动

- `schemas/agent-api-key.schema.ts`：`agentId` + `keyHash`(unique) + `keyPrefix` + `name` + `isActive` + `expiresAt` + `lastUsedAt` + `rotatedFromKeyId`；索引 `{agentId,isActive}`。
- `modules/agent-api-keys/agent-api-key.service.ts`：`generate` / `resolveAgentByKey`（REQ-005 鉴权复用）/ `list` / `revoke` / `rotate`。
- `modules/agent-api-keys/agent-api-key.controller.ts`：`POST /api/agents/:agentId/api-keys`、`GET`、`POST :keyId/rotate`、`DELETE :keyId`。
- `modules/agent-api-keys/agent-api-key.module.ts` + `dto/create-agent-api-key.dto.ts`；注册进 `app.module.ts`。

## 4. 验证结果

- `agent-api-key.service.spec.ts` 5 用例通过：哈希存储（不落明文）、有效/无效/过期 key 校验、revoke、rotate 溯源、缺失 agent 抛 404。
- `build:agents` 编译通过、ESLint 通过。

## 5. 遗留 / 待确认

- 会话级 token（承载「实习生临时拉起」的会话级额度隔离）后续版本再补（D-019 演进）。
- Agent 详情页的 API Key 管理 UI 未做（先落管理端点，前端后续补）。
