# AGENT_TOOL_REQ-001 无用内置工具清理（代码阅读 + 智能工程）

## 1. 需求描述

删除 13 个无用/低使用率的内置工具（代码阅读类 5 个 + 智能工程类 8 个），收敛内置工具目录，仅保留必要工具。

## 2. 验收条件

- [ ] 13 个工具从 `BUILTIN_TOOLS` 与 `TOOL_ID__*` 常量中移除。
- [ ] 对应 5 个 handler + 2 个 util + 4 个 spec 删除。
- [ ] `tool-execution-dispatcher.service.ts` 不再包含已删除工具的分发 case。
- [ ] `tool.module.ts` / `builtin/index.ts` 不再注册已删除 handler。
- [ ] `agent.constants.ts` 移除 3 个代码阅读工具常量。
- [ ] `scripts/seed/role.ts` 角色种子不再引用已删除工具。
- [ ] `scripts/seed/builtin-tool-seed.ts` 的 purge 清单覆盖 13 个 ID。
- [ ] `internal-api-client.service.ts` 移除 `postEngineeringStatistics` / `postDocsHeatRefresh` / `callDiscussionApi`。
- [ ] `typecheck` / `lint` / 相关 spec 通过。

## 3. 关联

- 计划：`docs/plan/AGENT_TOOL_UNUSED_BUILTIN_CLEANUP_PLAN.md`
- 功能：`docs/feature/AGENT_TOOL.md`

## 4. Fix 列表

（无）

## 5. 状态

- [x] 开发完成
- [x] 文档更新
- [ ] 提交
