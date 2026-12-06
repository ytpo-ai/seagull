# Requirement: REQ-0007_AGENT_API_KEY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0007 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Connector / LLM Proxy 鉴权） |
| 所属 Plan | [SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN](../plan/SEAGULL_CP_M2_CONNECTOR_PROXY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

外部 agent 工具要零改造接入 LLM Proxy，需要一个「agent 级」长期凭证：外部工具在 `api_key` 填入该 key，Seagull 据此解析出 agentId 完成鉴权（D-019）。当前仅有 **Project API Key**（`project_api_keys`，项目级网关认证），没有 agent 级代理鉴权凭证。本需求落地 Agent API Key 的完整生命周期，作为 M2 的接入基座。

### 2.2 目标

1. 新增 `agent_api_keys` schema：`agentId` + `keyHash`（sha256）+ `keyPrefix` + `name` + `isActive` + `expiresAt` + `lastUsedAt` + `rotatedFromKeyId`（轮换溯源），对齐 `ProjectApiKey` 模式。
2. 提供 `agent-api-key.service`：生成（明文仅返回一次）、按 key 校验（hash 匹配 + active + 未过期 → 返回 agentId）、轮换（生成新 key、旧 key 失效）、失效（revoke）、列表（脱敏）。
3. 提供管理端点：`POST/GET/DELETE /api/agents/:id/api-keys`（轮换 = delete 旧 + create 新，或专用 rotate）。
4. 与 Project API Key **分层**：Project Key = 项目级网关认证（`sk-proj-` 前缀）；Agent Key = agent 级代理鉴权（`sk-agent-` 前缀），两者互不替代。

### 2.3 验收条件

- [ ] `agent_api_keys` schema 落库，`keyHash` 唯一索引、`agentId` 索引、`isActive`/`expiresAt` 字段齐全。
- [ ] 明文 key 仅在生成时返回一次；存储为 sha256 hash（单测断言不落明文）。
- [ ] 校验：有效 key → 返回 agentId；`isActive=false` / 过期 / 不存在 → 拒绝。
- [ ] 轮换：生成新 key 后旧 key 立即失效，`rotatedFromKeyId` 正确记录。
- [ ] 列表接口返回脱敏信息（`keyPrefix` + hint，不含 hash/明文）。
- [ ] 相关单测通过；`CONNECTOR.md` 追溯表已登记；roadmap §5 M2 状态更新。

## 3. 技术方案摘要

- **Schema**：`apps/agents/src/schemas/agent-api-key.schema.ts`（collection `agent_api_keys`），复用 `ProjectApiKey` 的哈希思路（`crypto.createHash('sha256')` + `keyPrefix`）。
- **服务**：`apps/agents/src/modules/agent-api-keys/agent-api-key.service.ts` + `agent-api-key.controller.ts` + `agent-api-key.module.ts`；注册进 `app.module.ts`。
- **Key 格式**：`sk-agent-<随机>`，`keyPrefix` 取前若干字符用于 UI 识别；生成用 `randomBytes`/`randomUUID`。
- **鉴权集成**：为 REQ-005（Proxy 第 1 步）暴露 `resolveAgentByKey(rawKey)` 方法；M2 内暂不接入 gateway 的 `GatewayAuthGuard`（Proxy 端点自行鉴权）。
- **分层说明**：`sk-proj-`（Project）与 `sk-agent-`（Agent）前缀显式区分，避免误判。

### 影响范围

- **后端**：`apps/agents/src/schemas/agent-api-key.schema.ts` + `modules/agent-api-keys/`。
- **前端**：M2 暂不新增 UI（管理端点先行，Agent 详情页 Key 管理 UI 后续补）。
- **数据库**：新增 `agent_api_keys` 集合。
- **API**：`POST/GET/DELETE /api/agents/:id/api-keys`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0007_DEVELOPMENT.md) | 已落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **风险**：Key 明文泄漏 → 只返回一次 + 哈希存储 + 日志脱敏（复用 gateway 的 sensitiveKeyPattern 思路）。
- **边界**：本需求只做 Key 生命周期 + 鉴权解析；会话级 token（承载实习生临时拉起）后续版本再补（D-019）。
- **依赖**：无（复用 `EncryptionUtil`/哈希模式 + `ProjectApiKey` 参考）；为 REQ-005（Proxy 鉴权）提供 `resolveAgentByKey`。
