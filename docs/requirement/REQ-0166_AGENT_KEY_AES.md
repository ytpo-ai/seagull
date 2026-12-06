# Requirement: REQ-0166_AGENT_KEY_AES

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0166 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-8a4fe426-e714-4bac-84de-665be0fe14f7 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

内部 runtime 改走 HTTP 网关时需出示 bot key（`sk-agent-*`），但当前 `agent_api_keys` 存 **sha256 单向哈希**，明文只在生成时返回一次、不可反解，运行时无法取回明文。

### 2.2 目标

将 `sk-agent-*` 存储从 sha256 单向哈希改为 **AES-256-GCM 可逆加密**，并新增受控的明文恢复能力供内部 runtime 使用；同时保留确定性指纹用于鉴权查表。

### 2.3 验收条件

- [ ] `agent_api_keys` 由 `keyHash`（sha256）改为 `keyCiphertext`（AES-256-GCM）+ 确定性查表指纹。
- [ ] `generate` / `rotate` 复用 `EncryptionUtil` 加密，`resolveAgentByKey` 仍能正确鉴权（查表指纹匹配）。
- [ ] 新增 `getKeyPlaintext(agentId, keyId)` 供受信内部服务取明文，访问受控 + 审计。
- [ ] 存量 `sk-agent-*` 因 sha256 不可反解而一次性重签迁移（提供迁移脚本/流程）。
- [ ] `/v1/chat/completions` 等共用 `resolveAgentByKey` 的路径不回归。

## 3. 技术方案摘要

- `agent-api-key.schema.ts`：`keyHash` → `keyCiphertext` + `keyFingerprint`（sha256 或 keyed-HMAC，用于查表）。
- `agent-api-key.service.ts`：`hashKey` → `encryptKey`（`EncryptionUtil`）；`resolveAgentByKey` 按指纹查表；新增 `getKeyPlaintext`（解密）。
- 迁移：存量 sha256 key 无法反解 → 重签（旧 key 失效、生成新 key）。
- 安全：加密密钥独立管理，解密能力仅对受信内部服务开放。

### 影响范围

- **后端**：`agent-api-key.schema.ts`、`agent-api-key.service.ts`、`EncryptionUtil` 复用、迁移脚本。
- **数据库**：`agent_api_keys`（字段变更 + 存量重签）。
- **API**：Agent API Key 管理接口（generate/rotate/list 脱敏口径微调）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0166_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 安全降级（sha256→AES）是「内部走 HTTP 出示 key」的主动代价，必须配密钥管理 + 解密端点管控。
- AES-GCM 随机 IV 不可比，故仍需确定性指纹查表；两者并存（ciphertext 恢复 + fingerprint 鉴权）。
