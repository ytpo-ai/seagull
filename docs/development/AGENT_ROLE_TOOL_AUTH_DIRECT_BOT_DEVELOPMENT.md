# Development: AgentRole 工具鉴权下放 Bot（角色仅作提示）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | 无（直接需求，未拆 REQ） |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md)、[AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | 无（用户直接指定缩小范围实施） |
| 开发日期 | 2026-11-20 |
| 状态 | 已完成 |

## 2. 实现摘要

将「工具/权限经角色（`agent_roles`）白名单与权限继承的鉴权链路」**注释禁用**，改为「工具/权限直接分配给 Bot（`agent.tools` / `agent.permissions`）」，角色退化为创建 Bot 时的提示字段（名称/prompt 模板/层级提示）。

关键约束（按用户要求缩小范围）：
- **不改 Schema**：`Agent` 仍存 `roleId`，`AgentRole` 的 `tools/permissions/exposed` 等字段仍保留。
- **只注释、不删除**：所有被禁用的逻辑以 `// [禁用]` 注释保留，便于回滚。
- 角色白名单/权限继承/角色权限聚合在创建、更新、执行三处均不再生效。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | `createAgent`/`updateAgent` 注释掉 `ensureToolsWithinRolePermissionWhitelist`（角色工具白名单校验）与 `inheritRoleProfilePermissions`（角色权限继承）；`tools`/`permissions` 直接来自请求体 |
| `app/backend/apps/agents/src/modules/agents/agent-role.service.ts` | `getAllowedToolIds` 只保留 `agent.tools + AUTH_FREE_TOOL_IDS`，注释掉合并 `role.tools` |
| `app/backend/apps/agents/src/modules/tools/tool-execution.service.ts` | 工具执行鉴权注释掉 `resolveRoleAndProfilePermissions(agent.roleId)` 角色权限聚合，`requiredPermissions` 只取 `agent.permissions + 执行上下文` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/components/agents/hooks/useAgentToolFilter.ts` | 注释按角色工具权限集白名单过滤，所有启用工具均可选 |
| `app/frontend/src/components/agents/hooks/useAgentFormSync.ts` | 注释切换角色时按角色过滤已选工具，仅保留 prompt 模板/tier 提示同步 |
| `app/frontend/src/components/agents/CreateAgentModal.tsx` | 注释「白名单模式」提示，改为「工具直接分配给 Bot，不再经过角色授权」 |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | 注释「历史工具不在角色白名单」警告与「白名单模式」提示 |
| `app/frontend/src/pages/HRManagement.tsx` | 注释「工具权限管理」Tab 入口 + 角色表格 Capabilities/Tools/Exposed 列 |
| `app/frontend/src/pages/Tools.tsx` | 注释「工具权限集管理」Tab 入口 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | 本轮不改 schema、不改 `roleId`，不迁移数据 |

## 4. 验证结果

- [x] 后端 `npm run build:agents` 通过
- [x] 后端 `eslint`（3 个改动文件）通过
- [x] 前端 `npm run build`（`tsc && vite build`）通过
- 验证说明：受影响 spec 未断言被注释的方法调用，无需改动

## 5. 踩坑记录

- 前端 `tsconfig` 开启 `noUnusedLocals`/`noUnusedParameters`，注释调用点需同步处理派生变量/入参；对不再参与过滤的 hook 入参采用 `void` 引用保持编译通过。
- 后端 `tsconfig` 未开启 unused 检查，注释方法调用点后方法保留为无害死代码，eslint 亦不报类方法未使用。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | 无 | — |
