# Requirement: REQ-0213_REMOVE_AGENT_PERMISSIONS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0213 |
| 所属 Feature | [Agent Tool](../feature/AGENT_TOOL.md) · [Agent BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN](../plan/TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN.md)（增补） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-015801d5-9c5e-473b-ba9d-7dc9ddcbd485 |
| 状态 | done |
| 创建日期 | 2026-12-09 |
| 最后更新 | 2026-12-09 |

## 2. 需求描述

### 2.1 背景

REQ-0212 已把工具执行鉴权收敛为「工具分配即可用」，`Agent.permissions` 不再参与任何判定，但字段与相关代码仍在（schema、创建/编辑/克隆/导入导出、seed、专属助理模版、MCP 建 bot 参数、前端类型与弹窗），容易误导为「还需要配权限」。

### 2.2 目标

彻底删除 bot（Agent）维度的 `permissions`：

1. 数据库：`agent_bots.permissions` 字段从 Schema 移除，并提供迁移脚本 `$unset` 历史数据。
2. 后端：创建/更新/列表/MCP 建 bot/team seed/专属助理模版不再读写该字段；`shared/types.ts` 的 `Agent` 镜像类型同步移除。
3. 前端：`Agent` 类型、创建/编辑弹窗（含「自动赋权」残留逻辑与工具权限徽标）、克隆、JSON 导入导出、导入模版全部移除。
4. 文档：feature / API 文档同步，避免继续描述「自动赋权」。

### 2.3 不在范围内（保留）

- `agent_roles.permissions` / `permissionsManual` / `permissionsDerived`（角色实体，仍用于 MCP Profile 与工具权限集展示）。
- `AgentMcpProfile` / `AgentToolPermissionSet` 的 `permissions`（角色派生，非 bot 字段）。
- `tool.requiredPermissions`（工具元数据，保留展示，不再鉴权）。
- API Key 级 `executionContext.auth.permissions` / `scopes`（凭证级授权链）。
- `Employee.permissions`（员工实体字段，与 bot 无关）。

### 2.4 验收条件

- [x] `Agent` Schema 与 `src/shared/types.ts` 中不再有 `permissions`
- [x] 创建 bot（REST / MCP 工具）、更新 bot、team seed、专属助理模版均不再写入 `permissions`
- [x] 前端无 `agent.permissions` 读写；创建/编辑弹窗不再展示工具 `requiredPermissions` 徽标与「自动赋权」开关
- [x] Bot JSON 导出不含 `permissions`，导入旧 JSON 含 `permissions` 时不报错（忽略该字段）
- [x] 迁移脚本 `migrate:remove-agent-permissions` 可 `--dry-run` 预览、幂等 `$unset`
- [x] 现有闸门不变：工具分配（`agent.tools ∪ builtinForAllBots`）、intern tier 系统工具黑名单、API key scope、bot 活跃态/项目归属

## 3. 技术方案摘要

- Schema 删除字段 → Mongoose strict 模式下客户端多传 `permissions` 会被忽略，无需额外校验层。
- 迁移脚本放在 `app/backend/scripts/migrate/remove-agent-permissions.ts`，注册 `package.json` 的 `migrate:remove-agent-permissions`。
- 前端删除 `buildAutoGrantedPermissions` / `getToolRequiredPermissionIds` 两个仅服务该字段的 helper。

### 影响范围

- **后端**：`agent.schema.ts`、`agent.service.ts`、`agent-tool-handler.service.ts`、`shared/types.ts`、`team-seed-loader.ts`、`employee.service.ts`、`builtin-tool-catalog.ts`（Create Bot 参数）、迁移脚本
- **前端**：`types/index.ts`、`CreateAgentModal.tsx`、`EditAgentModal.tsx`、`pages/Agents.tsx`、`components/agents/agent-json.ts`、`ImportAgentPanel.tsx`、`components/agents/utils.ts`
- **数据**：`agent_bots.permissions` 迁移删除（历史数据 `$unset`）
