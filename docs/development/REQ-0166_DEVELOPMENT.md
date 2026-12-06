# Development: REQ-0166_AGENT_KEY_AES

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0166_DEVELOPMENT |
| 关联 Requirement | [REQ-0166_AGENT_KEY_AES](../requirement/REQ-0166_AGENT_KEY_AES.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

`agent_api_keys` 由 sha256（`keyHash`）改为 **AES-256-GCM 可逆密文（`keyCiphertext`）+ 确定性查表指纹（`keyFingerprint`，sha256）**。新增 `getKeyPlaintext(agentId, keyId)` 与 `getRuntimeKeyPlaintext(agentId)` 供受信内部服务取明文，附审计日志；`resolveAgentByKey` 按 `keyFingerprint` 查表，共用路径（`/v1/chat/completions`）不回归。存量 sha256 旧 key 不可反解，提供迁移脚本重命名 + 列重签清单。

独立加密密钥（风险缓解）：agent key 使用 `AGENT_KEY_ENCRYPTION_KEY`（缺省回退 `ENCRYPTION_KEY`）+ 独立 salt `ai-agent-team-agent-key-salt`，与 Provider API Key（`ENCRYPTION_KEY` + 默认 salt）隔离。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/agent-api-key.schema.ts` | `keyHash` → `keyFingerprint` + `keyCiphertext` |
| `app/backend/apps/agents/src/modules/agent-api-keys/agent-api-key.service.ts` | `EncryptionUtil` 加密/解密、`fingerprintKey`、`getKeyPlaintext`、`getRuntimeKeyPlaintext` |
| `app/backend/src/shared/utils/encryption.util.ts` | 新增 `encryptWithSecret`/`decryptWithSecret`（独立密钥域） |
| `app/backend/apps/agents/src/modules/agent-api-keys/agent-api-key.service.spec.ts` | 更新为 AES 密文 + 指纹断言 + 明文恢复用例 |
| `app/backend/scripts/migrate/agent-api-key-aes-resign.ts` | 迁移：`keyHash`→`keyFingerprint` + 列出无密文需重签的 key |
| `app/backend/package.json` | 新增 `migrate:agent-api-key-aes-resign` 脚本 |
| `app/backend/.env.example` | 新增 `AGENT_KEY_ENCRYPTION_KEY` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_api_keys.keyHash` → `keyFingerprint` | sha256 查表指纹（唯一） |
| `agent_api_keys.keyCiphertext`（新增） | AES-256-GCM 可逆密文（`iv:authTag:ciphertext`） |

## 4. 验证结果

- [x] 单元测试通过（`agent-api-key.service.spec.ts` 6/6）
- [x] TypeCheck 通过（`nest build agents`）
- 验证说明：`resolveAgentByKey` 指纹查表、`getKeyPlaintext` 解密/无密文返回 null 均验证通过。

## 5. 踩坑记录

- AES-GCM 随机 IV 不可比，鉴权必须用确定性 `keyFingerprint`（sha256），与密文并存。
- 存量 sha256 key 无法反解 → 迁移脚本只重命名字段（仍可鉴权），`getKeyPlaintext` 对无密文 key 返回 null，需管理员重签。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
