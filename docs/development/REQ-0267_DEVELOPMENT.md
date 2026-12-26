# Development: REQ-0267_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0267_DEVELOPMENT |
| 关联 Requirement | [REQ-0267](../requirement/REQ-0267_SEAGULL_WORK_DETAIL_UI_POLISH.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d5358214bffeWTJhDPnui9qG1x |
| 开发日期 | 2026-12-25 |
| 状态 | 已完成 |

## 2. 实现摘要

落地 PLAN-0307 §10 / REQ-0267 的 Seagull 任务详情 4 项细节优化：

- **待验收详去掉「验收通过」「继续」**：`TaskDetailModal` 的 actions 移除 `awaiting-review` 分支（`isAssignee` 一并删除），保留 `bot-completed` 的「提交验收」与阻塞时「解除阻塞」；列表行「验收」入口与 `ReviewModal` 不变。
- **状态跟踪备注改行下**：去掉「备注」列与 `from → to` 行，表头改为 3 列「人/bot 操作｜操作后状态｜时间」；有备注（`note || reason`）时在操作行下方渲染 `colSpan=3` 的整行子行，无备注不渲染空行。
- **history 移除 `from`/`to`**：`WorkItemHistoryEntry` schema 删除 `from`/`to`；`work-queue.service.ts` 全部 history 写入点（`create`/`run`/`transition`/`block`/`unblock`/`sweepStalled`）去掉 `from`/`to` 写入（`transition` 的 `from`/`toExecutor` 参数保留用于归属/审计逻辑）；`connector-gateway.toTaskDto` 停止透出 `from`/`to`；`task-seed-loader` 种子 history 同步清理；前端 `WorkItemHistoryEntry` 类型删除 `from`/`to`，`actorLabel` 只用 `actorType`/`actorId`。旧文档中已有的 `from`/`to` 读取时被忽略、不报错（无数据迁移）。
- **完成备注**：基础信息 tab「执行会话」上方展示「完成备注」，口径与 MCP `task.get` 的 `completionNote` 一致（history 中最近一条 `action === 'bot-completed'` 且非空 `note`），无则不渲染。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItemHistoryEntry` 删除 `from` / `to` 两个 `@Prop`，保留 `action/at/source/actorType/actorId/note/reason/status` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `create`/`run`/`transition`/`block`/`unblock`/`sweepStalled` 全部 history 写入去掉 `from`/`to`；`transition()` 的 `from`/`toExecutor` 参数保留 |
| `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts` | `createdBy` 注释更新为 actorId 口径（不再提 history `from`） |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `toTaskDto` 的 history 入参类型与映射去掉 `from`/`to` |
| `app/backend/scripts/bootstrap/task-seed-loader.ts` | 种子任务的 `history[0]` 去掉 `from`/`to` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/workQueueService.ts` | `WorkItemHistoryEntry` 删除 `from`/`to` |
| `app/frontend/src/pages/WorkQueue.tsx` | `TaskDetailModal`：① 删除 `awaiting-review` 的「验收通过」「继续」actions 与 `isAssignee`；② `actorLabel` 仅用 `actorType`/`actorId`；③ 状态跟踪 3 列 + 备注整行子行；④ 基础信息 tab「执行会话」上方新增「完成备注」 |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 删除 `$push.history.to` 断言，改为断言 `action`/`status` 且 history 无 `from`/`to` |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.spec.ts` | DTO history 期望去掉 `from`/`to` |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `work_items.history[].from/to` | schema 移除字段；旧文档中的 `from`/`to` 读取忽略，不迁移 |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过（单测 + 构建）
- 验证说明：
  - 后端 Jest：`work-queue.service.spec.ts`、`connector-gateway.service.spec.ts`、`task-tool-handler.service.spec.ts` 共 3 套件 / 93 用例全绿。
  - 后端 ESLint：改动文件无告警；`nest build agents` 构建通过。
  - 前端：`npm run build`（`tsc && vite build`）通过。

## 5. 踩坑记录

- `pnpm exec tsc --noEmit -p tsconfig.json` 在 backend 根有 4 条既有无关报错（`mcp-client.controller.ts` TS4053 `McpClientServerView` 无法命名），与本次改动无关；`nest build agents` 构建通过。
- 工作区当时直接位于 `PLAN-0307/feat/work-detail-page-optimization` 分支（plan 分支），按约定在隔离目录中修改并提交。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
