# Development: REQ-0189_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0189_DEVELOPMENT |
| 关联 Requirement | [REQ-0189_AGENT_ROLE_DATA_CONVERGE](../requirement/REQ-0189_AGENT_ROLE_DATA_CONVERGE.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | —（迭代收敛，无正式 plan） |
| Agent Name | dsh |
| Agent Session | session-57508bc6-e3cd-4390-a3a5-3c86dc35a99a |
| 开发日期 | 2026-11-30 |
| 状态 | 已完成 |

## 2. 实现摘要

收敛角色（`agent_roles`）数据模型：① 建 bot 时默认 `systemPrompt` 来源统一为 `role.promptTemplate`（`description` 保留不删）；② `capabilities` 明确为「能力标签」（描述性），`permissions` 为「授权」，`hasPermission` 不再并入 `capabilities`；③ 新增可扩充的中文能力标签集；④ seed 数据相应调整。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/agents/agent.service.ts` | `buildDefaultIdentitySystemPrompt` 兜底改为返回 `role.promptTemplate` |
| `apps/agents/src/modules/tools/builtin/agent-tool-handler.service.ts` | `grantedPermissions` 去掉 `profile.capabilities`；`getRoleMapByIds` 去掉 capabilities 归并；`capabilitySet` 改用 `profile.capabilities` |
| `src/shared/agent-capability.ts` | 新增可扩充能力标签集 `AGENT_CAPABILITY_TAGS` + `isAgentCapabilityTag` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `src/components/agents/utils.ts` | `buildDefaultIdentityPrompt` 改为返回 `role.promptTemplate` |
| `src/components/agents/hooks/useAgentFormSync.ts` | 角色切换默认 systemPrompt 联动同步去掉 name 参数 |

### 数据库 / Schema / 种子

| 变更 | 说明 |
|------|------|
| `agent_roles.capabilities` | 语义改为「能力标签」（中文描述），不再并入 `hasPermission` |
| `teams/base/roles.json` | `capabilities` → 中文标签；`permissions` 空；`tools` 保留 |
| `teams/software-team/roles.json` | 同上；`tools` 空 |
| `teams/marketing-team/roles.json` | 同上；`tools` 空 |

## 4. 验证结果

- [x] Lint / TypeCheck 通过（`nest build agents` / `nest build legacy` exit 0；前端 `tsc --noEmit` exit 0）
- [x] seed JSON 校验通过（3 个 roles.json + manifest.json）
- 验证说明：改动为数据模型语义收敛，无新增单测；构建通过即验证。

## 5. 踩坑记录

- `agent-capability.ts` JSDoc 注释里 `teams/*/roles.json` 的 `*/` 会提前闭合块注释导致 TS1127，改为「teams 下各 roles.json」规避。
- 提交时发现 REQ-0186 的 `agents.json→bot.json` 重命名已在索引（staged），通过 `git reset` 复位索引后精确暂存本人文件，避免混入他人改动。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
