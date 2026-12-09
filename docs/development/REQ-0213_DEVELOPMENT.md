# REQ-0213 开发记录：删除 Agent.permissions

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0213 |
| 所属 Plan | [PLAN-0290](../plan/TOOL_MANAGEMENT_BUILTIN_AND_UPDATE_PLAN.md)（增补） |
| 分支 | `PLAN-0290/feat/tool-builtin-for-all-bots` |
| Agent Name | dsh |
| Agent Session | session-015801d5-9c5e-473b-ba9d-7dc9ddcbd485 |
| 状态 | done |
| 完成日期 | 2026-12-09 |

## 2. 实现摘要

- **Schema**：`agent_bots` 删除 `permissions` 字段；`src/shared/types.ts` 的 `Agent` 镜像接口同步删除。
- **写入点清理**：`agent.service.createAgent`、`agent-tool-handler.createAgentByMcp`（含 payload 与参数声明）、`team-seed-loader`（bot 文档）、`employee.service`（专属助理模版创建）、`builtin-tool-catalog` 的 Create Bot 参数。
- **读取点清理**：`agent-tool-handler.listAgentsByMcp` 不再把 `plain.permissions` 并入 granted 集合（角色/Profile 权限仍保留，用于权限集展示）。
- **前端**：`Agent` 类型、创建/编辑弹窗 payload、克隆、JSON 导出/导入、导入模版移除 `permissions`；删除 `buildAutoGrantedPermissions` / `getToolRequiredPermissionIds` 与工具权限徽标、「自动赋权」残留逻辑。
- **迁移**：新增 `scripts/migrate/remove-agent-permissions.ts`（`--dry-run` 预览 + `$unset` 幂等），注册 `npm run migrate:remove-agent-permissions`。

## 3. 代码改动点

| 文件 | 改动 |
|---|---|
| `apps/agents/src/schemas/agent.schema.ts` | 删除 `permissions` @Prop |
| `apps/agents/src/modules/agents/agent.service.ts` | 删除创建写入与注释掉的角色权限继承块 |
| `apps/agents/src/modules/tools/builtin/agent-tool-handler.service.ts` | 创建参数/payload 去掉 `permissions`；列表不再合并 `plain.permissions` |
| `apps/agents/src/modules/tools/builtin-tool-catalog.ts` | Create Bot 工具参数去掉 `permissions` |
| `src/shared/types.ts` | `Agent` 接口删除 `permissions` |
| `scripts/bootstrap/team-seed-loader.ts` | bot 文档不再写 `permissions`（角色 seed 保留） |
| `src/modules/employees/employee.service.ts` | 专属助理模版创建不再透传 `permissions` |
| `scripts/migrate/remove-agent-permissions.ts` | 新增迁移脚本 |
| `package.json` | 新增 `migrate:remove-agent-permissions` |
| `app/frontend/src/types/index.ts` | `Agent` 删除 `permissions` |
| `app/frontend/src/components/agents/CreateAgentModal.tsx`、`EditAgentModal.tsx` | 删除赋权计算、payload 字段、工具权限徽标、未用的 `allowedTools` 解构 |
| `app/frontend/src/components/agents/agent-json.ts` | 导出/导入删除 `permissions` |
| `app/frontend/src/components/agents/ImportAgentPanel.tsx` | 模版 JSON 删除 `permissions` |
| `app/frontend/src/pages/Agents.tsx` | 克隆 payload 删除 `permissions` |
| `app/frontend/src/components/agents/utils.ts` | 删除 `buildAutoGrantedPermissions` / `getToolRequiredPermissionIds` |

## 4. 验证

- `npx tsc --noEmit -p tsconfig.json`（后端）通过（仅剩 `mcp-client.controller.ts` 的存量 TS4053）。
- 前端 `npx tsc --noEmit` 通过。
- `npx jest apps/agents` → `Tests: 4 failed, 429 passed`；4 个失败用例（meeting 2 / identity-kernel 1 / agent-executor 1）与 3 个无法编译的 spec（dashboard / llm-log / agent-run-score）在 **main 上同样失败**（用 `git worktree` 拉 main 基线对比确认），非本次引入。

## 5. 迁移执行

```bash
cd app/backend
npm run migrate:remove-agent-permissions -- --dry-run   # 预览
npm run migrate:remove-agent-permissions                # 执行 $unset
```

Mongoose strict 模式下，旧客户端/旧 JSON 仍携带 `permissions` 时会被静默忽略，不需要额外兼容层。

## 6. 保留项（刻意不动）

`agent_roles.permissions*`（角色实体）、`AgentMcpProfile` / `AgentToolPermissionSet.permissions`（角色派生展示）、`tool.requiredPermissions`（工具元数据）、API Key 的 `auth.permissions` / `scopes`、`Employee.permissions`。
