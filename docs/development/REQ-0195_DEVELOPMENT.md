# Development: REQ-0195_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0195_DEVELOPMENT |
| 关联 Requirement | [REQ-0195](../requirement/REQ-0195_ONBOARDING_CHECKIN.md) |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e5defa54-ea46-465f-9ec9-be4d325c1b22 |
| 开发日期 | 2026-11-30 |
| 状态 | 已完成 |

## 2. 实现摘要

落地「Onboarding 打卡」端到端：新增内置打卡工具 + 打卡数据模型 + 概览页看板 + 打卡任务 seed；将 Onboarding 项目与打卡任务归入独立的「Onboarding 数据」引导步骤（第 5 步），并新增引导工作总结页。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/tools/builtin-tool-definitions.ts` | 新增 `TOOL_ID__CHECKIN_CREATE = 'builtin.work.checkin.create'`。 |
| `apps/agents/src/modules/tools/builtin-tool-catalog.ts` | 新增打卡工具条目（`authFree`、参数 `executor/note`）。 |
| `apps/agents/src/schemas/bot-checkin.schema.ts` | 新增 `bot_checkins` 集合（id/agentId/botName/executor/note/checkedInAt）。 |
| `apps/agents/src/modules/tools/builtin/checkin-tool-handler.service.ts` | 新增 `CheckinToolHandler.checkin()`：解析 bot 名 + 写打卡记录。 |
| `apps/agents/src/modules/tools/builtin/index.ts` / `tool-execution-dispatcher.service.ts` / `tool.module.ts` | 注册 handler + 路由 + schema 注入。 |
| `apps/agents/src/modules/dashboard/dashboard.{module,service,controller}.ts` | 注入 `bot_checkins`，新增 `GET /dashboard/checkins`。 |
| `scripts/bootstrap/project-seed-loader.ts` | `seedProjects` 返回项目 `_id` 映射（供任务 seed 解析 projectId）。 |
| `scripts/bootstrap/task-seed-loader.ts`（新增） | `seedOnboardingTasks`：读 `tasks.json` → 幂等 upsert `work_items`（executorId 空 = 任务池）。 |
| `scripts/bootstrap/bootstrap-steps.ts` | 撤销 `roles-tools-bots` 内静默 seed 项目；新增 `stepOnboardingDataInit`（项目 + 任务 + 写 ready/seedManifestVersion）。 |
| `libs/common/src/bootstrap.constants.ts` / `src/shared/schemas/system-bootstrap.schema.ts` / `scripts/bootstrap/bootstrap-worker.ts` | 注册 `onboarding-data` 步骤与 `onboarding-data.init` 命令。 |
| `app/data/seed/tasks.json`（新增）/ `manifest.json` | 打卡任务定义；manifest 版本 3 → 4，登记 `tasks` bundle。 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/bootstrapService.ts` | `BootstrapCommandType` 增加 `onboarding-data.init`。 |
| `app/frontend/src/pages/Setup.tsx` | 新增第 5 步「Onboarding 数据」；完成后展示引导工作总结页 + 「知晓，去登录」。 |
| `app/frontend/src/services/dashboardService.ts` | 新增 `getCheckins()` + `DashboardCheckin`。 |
| `app/frontend/src/pages/Dashboard.tsx` | 概览页新增「Bot 打卡看板」表格（bot名/执行器/打卡时间）。 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 新增集合 `bot_checkins` | 打卡记录（agentId/botName/executor/checkedInAt）。 |
| `work_items` | 复用现有 schema，seed 写 `type=task`、`executorId=null`（任务池）。 |

## 4. 验证结果

- [x] Lint 通过（eslint 全部改动后端文件）
- [x] TypeCheck 通过（后端 tsc --noEmit 改动文件零报错；前端 tsc --noEmit 0 报错）
- [x] JSON 文件全部可解析（`node JSON.parse` 校验 projects/tasks/manifest）
- [ ] 端到端落库 dry-run（依赖本机 Mongo/Redis，未执行，留待联调）

## 5. 踩坑记录

- 打卡工具 `agentId` 是 bot 的 `id`（uuid），解析 bot 名时需用 `Types.ObjectId.isValid` 区分 `id` 与 `_id` 两种查询键。
- `task-seed-loader` 的 `doc` 不应塞 `undefined` 字段（`assignee/parentId/...`），否则 `$set` 产生脏字段；改为条件展开。
- Setup 新增第 5 步时，插入位置误删了第 3 步的闭合 `)}`，前端 tsc 报 `TS1005`，已补回。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
