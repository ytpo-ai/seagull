# Development: REQ-0178_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0178_DEVELOPMENT |
| 关联 Requirement | [REQ-0178](../requirement/REQ-0178_TOOL_DATA_REBUILD_MIGRATION.md) |
| 所属 Feature | [AGENT_TOOL](../feature/AGENT_TOOL.md) |
| 所属 Plan | [TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN](../plan/TOOL_NAMING_FOUR_SEGMENT_REFACTOR_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-00000c9c-9beb-4ff0-9e9a-106db61fad2e |
| 开发日期 | 2026-11-29 |
| 状态 | 已完成 |

## 2. 实现摘要

在 `scripts/seed/builtin-tool-seed.ts` 新增 `rebuild` 模式：删除 `agent_tools` / `agent_toolkits` 全部数据，随后按 sync 流程以新四段式 ID 重新导入 28 个工具。`agents.tools[]` 绑定不自动迁移，由用户手动重配。同时将该脚本独立的 `parseToolIdentity` 副本收敛为四段解析并移除 `executionChannel`。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `scripts/seed/builtin-tool-seed.ts` | `SeedMode` 增加 `rebuild`；`parseToolIdentity` 改四段；`toolSchema`/`toolkitSchema` 及 `buildBuiltinToolMetadata`/`upsertToolkit`/`alignStoredToolMetadata`/`syncToolkitsFromTools` 移除 `executionChannel`；`seedBuiltinTools` 增加清空重建分支 |

### 前端

无改动。

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agent_tools` / `agent_toolkits` | `rebuild` 模式 `deleteMany({})` 清空后 seed 重新导入 |
| `agent_tool_executions` | 保留，不清理 |

## 4. 验证结果

- [x] TypeCheck 通过（`ts-node --typeCheck` 加载成功）
- [x] 功能验证通过（`rebuild` 分支先 `deleteMany` 再按 sync 导入，`dry-run` 可预览清空数量）
- 验证说明：执行命令 `npx ts-node -r tsconfig-paths/register scripts/seed/builtin-tool-seed.ts --mode=rebuild`

## 5. 踩坑记录

- seed 脚本内维护了一份与 `tool-identity.util.ts` 重复的 `parseToolIdentity`，历史兼容分支（五段式/`gh` 前缀/旧四段式）只服务于已废弃的 DB 数据；清空重建后不再需要，直接简化为四段解析。
- `TOOL_IDS_TO_PURGE_ON_SYNC` 历史清理列表保留，rebuild 模式下 `deleteMany({})` 后该清理命中 0 条，无害。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
