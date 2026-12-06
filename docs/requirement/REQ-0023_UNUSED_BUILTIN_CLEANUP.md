# REQ-0023 无用内置工具清理（代码阅读 + 智能工程 + 编排 + 需求）

## 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0023 |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 需求描述

删除 27 个无用/低使用率的内置工具（代码阅读类 5 个 + 智能工程类 8 个 + 编排类 8 个 + 需求类 6 个），内置工具由 53 个收敛为 26 个，仅保留必要工具。

## 2. 验收条件

- [x] 27 个工具从 `BUILTIN_TOOLS` 与 `TOOL_ID__*` 常量中移除。
- [x] 对应 handler / util / spec 删除（repo、statistics、data-collection、discussion-outline、prompt-registry、orchestration、requirement）。
- [x] `tool-execution-dispatcher.service.ts` 不再包含已删除工具的分发 case。
- [x] `tool.module.ts` / `builtin/index.ts` 不再注册已删除 handler。
- [x] `agent.constants.ts` 移除代码阅读/编排/需求工具常量。
- [x] `scripts/seed/role.ts` 角色种子不再引用已删除工具。
- [x] `scripts/seed/builtin-tool-seed.ts` 的 purge 清单覆盖 27 个 ID。
- [x] `internal-api-client.service.ts` 移除 dead code（`postEngineeringStatistics` / `postDocsHeatRefresh` / `callDiscussionApi` / `callOrchestrationApi` / `callEiApi` / `callApiWithRetry` / `resolveEiBaseUrl`）。
- [x] `typecheck` / `lint` / 相关 spec 通过。

## 3. 关联

- 计划：`docs/plan/AGENT_TOOL_UNUSED_BUILTIN_CLEANUP_PLAN.md`
- 功能：`docs/feature/AGENT_TOOL.md`

## 4. Fix 列表

（无）

## 5. 状态

- [x] 开发完成
- [x] 文档更新
- [ ] 提交
