# Requirement: REQ-0189_AGENT_ROLE_DATA_CONVERGE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0189 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | —（迭代收敛，无正式 plan） |
| 需求管理 ID |  |
| Agent Name | dsh |
| Agent Session | session-57508bc6-e3cd-4390-a3a5-3c86dc35a99a |
| 状态 | done |
| 创建日期 | 2026-11-30 |
| 最后更新 | 2026-11-30 |

## 2. 需求描述

### 2.1 背景

角色（`agent_roles`）数据模型存在两处语义冗余/混乱：

1. `description` 与 `promptTemplate` 内容重复，且建 bot 时 `systemPrompt` 兜底来源不一致：种子加载器（`team-seed-loader`）用 `role.promptTemplate`，而 `createAgent` 空兜底用 `role.description`（`buildDefaultIdentitySystemPrompt`）。
2. `capabilities`（能力标签）与 `permissions`（授权）语义混杂：`capabilities` 被并入 `permissions` 参与 `hasPermission` 计算，而 seed 中 `capabilities` 恒为空、实际值全在 `permissions`。

### 2.2 目标

- 统一建 bot 时默认 `systemPrompt` 来源为 `role.promptTemplate`（`description` 字段保留不删）。
- 明确 `capabilities` = 能力标签（描述性）、`permissions` = 授权（授权体系），`hasPermission` 不再并入 `capabilities`。
- 提供一套可扩充的中文「能力标签集」作为 `capabilities` 唯一真相源。
- seed 数据：`capabilities` 承接中文能力标签、`permissions` 留空；tech/marketing 团队 `tools` 留空。

### 2.3 验收条件

- [x] 后端 `createAgent` 空 systemPrompt 兜底返回 `role.promptTemplate`
- [x] 前端角色切换默认 systemPrompt 联动同步为 `role.promptTemplate`
- [x] `hasPermission` 不再把 `capabilities` 并入 granted permissions
- [x] `capabilitySet` 投影只取 `role.capabilities`
- [x] 新增 `src/shared/agent-capability.ts` 可扩充能力标签集
- [x] seed：`capabilities` 用中文能力标签，`permissions` 空，software/marketing `tools` 空

## 3. 技术方案摘要

- 身份兜底：`buildDefaultIdentitySystemPrompt`（后端）/ `buildDefaultIdentityPrompt`（前端）改为直接返回 `role.promptTemplate`。
- `agent-tool-handler.service.ts`：`grantedPermissions` 与 `getRoleMapByIds` 均去掉 `capabilities` 归并；`capabilitySet` 改用 `profile.capabilities`。
- 新增 `src/shared/agent-capability.ts`：`AGENT_CAPABILITY_TAGS` + `isAgentCapabilityTag`（登记点，运行时不强校验）。
- seed roles.json：capabilities → 中文标签，permissions 空，software/marketing tools 空。

### 影响范围

- **后端**：`agent.service.ts`、`agent-tool-handler.service.ts`、`src/shared/agent-capability.ts`
- **前端**：`utils.ts`、`useAgentFormSync.ts`
- **数据库**：`agent_roles`（`capabilities` 取值语义变更，存量需重新播种对齐，见备注）
- **API**：MCP `agents/list` 的 `capabilitySet`/`hasPermission` 计算语义调整

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0189_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `role.description` 字段按需保留，本次仅改 systemPrompt 兜底来源，不删字段。
- `agent_role_registry_read/write` 等纯权限 slug 不再放入 `capabilities`；若 HR bot 需调用 role 工具，需在 bot 级授予对应权限。
- seed manifest `version` 需升到 2 触发重新播种；该 manifest 与 REQ-0186 的 `agents→bot` 重命名同文件纠缠，版本号提交需与 REQ-0186 协同（本次未一并提交）。
