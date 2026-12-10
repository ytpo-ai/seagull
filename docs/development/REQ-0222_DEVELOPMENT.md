# Development: REQ-0222 编号计数器 + builtin.work.number.reserve 工具

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0222 |
| 所属 Plan | PLAN-0294 |
| 所属 Feature | WORK_QUEUE |
| Agent Name | dsh |
| Agent Session | — |
| 创建日期 | 2026-12-11 |

## 2. 实现摘要

1. **计数器落 `projects` 集合**：`project.schema.ts` 新增 `planSeq` / `reqSeq` 字段（缺省 0），按项目隔离、数据落在项目数据上（无独立 `number_counters` 集合）。
2. **root backend 原子分配**：`ProjectsService.reserveNumber(projectId, kind, count, init)` 用 pipeline update 一次覆盖「字段缺失/已存在」，`$add: [{ $ifNull: ['$field', init ?? 0] }, count]` 原子自增；`formatReservedNumber` 输出 `PLAN-{seq}` / `REQ-{seq}`（补零 4 位）。内部端点 `POST /api/projects/:id/reserve-number`（kind 校验）。
3. **agents 侧工具链路**：`InternalApiClient.reserveNumber` → `NumberToolHandler.reserve`（解析调用方项目 + 鉴权限制）→ `tool-execution-dispatcher` case → MCP `tools/call`。
4. **鉴权限制**：project key → `executionContext.auth.projectId`；bot key → 按 `agentId` 查 `agent.projectId`；未绑定项目报错；显式 `projectId` 与绑定项目不一致报错。
5. **工具注册**：`builtin.work.number.reserve`（`builtinForAllBots: true`、`requiredPermissions: []`、`kind` 必填、`count` 默认 1 上限 100、`init`/`projectId` 可选）。

## 3. 测试结果

- 后端 `pnpm run build:legacy` 通过（exit 0）。
- 后端 `pnpm run build:agents` 通过（exit 0）。
- `tool-execution-dispatcher.service.spec.ts` 6/6 通过（含新增 number.reserve 路由用例）。
- `src/modules/projects/slugify.spec.ts` 4/4 通过。

## 4. 关键文件

- root backend：`app/backend/src/shared/schemas/project.schema.ts`、`app/backend/src/modules/projects/projects.service.ts`、`app/backend/src/modules/projects/projects.controller.ts`。
- agents：`app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts`、`tools/builtin-tool-definitions.ts`、`tools/builtin-tool-catalog.ts`、`tools/builtin/number-tool-handler.service.ts`（新）、`tools/builtin/index.ts`、`tools/tool-execution-dispatcher.service.ts`、`tools/tool.module.ts`、`tools/tool-execution-dispatcher.service.spec.ts`。

## 5. 遗留/注意事项

- seagull 项目首次引导：`number.reserve({ kind: 'plan', init: 293 })` / `{ kind: 'requirement', init: 221 }`（projectId 由绑定项目自动解析）。
- `init` 仅在计数字段为 0/不存在时生效（`$ifNull` 兜底），已存在则忽略，幂等安全、不会误重置。
- `projectId` 由鉴权上下文解析（bot 的 `agent.projectId` / project key 的 `auth.projectId`），工具调用方无需显式传入。
- 编号工具只服务 docs 的 `PLAN-<NNNN>` / `REQ-<NNNN>`，与工作队列 DB 条目 `id`（`randomUUID`）是两套 ID，未打通。
