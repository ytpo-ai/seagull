# Development: REQ-0262_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0262_DEVELOPMENT |
| 关联 Requirement | [REQ-0262](../requirement/REQ-0262_PROJECT_SHOW_TOOL.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-901712d6-8a11-49e3-b4a4-d295b48c9867 |
| 开发日期 | 2026-12-24 |
| 状态 | 已完成 |

## 2. 实现摘要

落地 PLAN-0306 / REQ-0262 的 `builtin.work.project.show` 工具：一次调用返回项目基础信息 + 成员（带姓名、区分管理员）+ 项目专属可用 bot（带能力），供专属助理编排选人与人工创建任务使用。

- **新增 `ProjectToolHandler.show(projectId)`**：经 `InternalApiClient.getProject` 拉项目（根后端 `GET /projects/:id`，带成员访问校验），`Employee` 模型解析成员姓名，`Agent` 模型查 `isActive=true` 且 `projectId` 为该项目的 bot；返回 `{ id, name, slug, description, members, bots }`。
- **成员访问校验**：按调用者员工身份签名调用根后端（relayed 员工 → 显式 actor 员工 → bot 认领员工 `seat_claims`），非项目成员由后端 403 拒绝；未认领且无员工上下文时按服务默认上下文调用，同样 fail-closed。
- **工具注册**：catalog（category `Task Management`、`requiredPermissions: task_read`、schema `required: ['projectId']`）、definitions 常量、dispatcher 路由、module provider/export、builtin 导出。
- **Seed 角色**：专属助理 + 管理 bot（base：HR总监 / 系统内置 / 人类专属助理；software-team：资深产品技术Leader）挂载 `builtin.work.project.show`。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/tools/builtin/project-tool-handler.service.ts`（新增） | `show(projectId)`：项目信息 + 成员姓名解析（admin 置 `isAdmin`）+ 项目专属 active bot 清单；解析调用者员工身份（relayed/auth/actor/seat claim）用于成员校验 |
| `app/backend/apps/agents/src/modules/tools/internal-api-client.service.ts` | 新增 `getProject(projectId, employeeId?)` → `GET /projects/:id`，带员工签名上下文复用成员访问校验 |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-definitions.ts` | 新增 `TOOL_ID__PROJECT_SHOW = 'builtin.work.project.show'` |
| `app/backend/apps/agents/src/modules/tools/builtin-tool-catalog.ts` | 注册工具（`Task Management` / `task_read` / `required: ['projectId']`） |
| `app/backend/apps/agents/src/modules/tools/builtin/index.ts` | 导出 `ProjectToolHandler` |
| `app/backend/apps/agents/src/modules/tools/tool.module.ts` | 注册/导出 `ProjectToolHandler` provider |
| `app/backend/apps/agents/src/modules/tools/tool-execution-dispatcher.service.ts` | 路由 `TOOL_ID__PROJECT_SHOW` → `projectToolHandler.show(parameters, agentId, executionContext)` |

### Seed

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/teams/base/roles.json` | `role-human-exclusive-assistant` / `role-human-resources-manager` / `role-system-builtin-agent` tools 补 `builtin.work.project.show` |
| `app/data/seed/teams/software-team/roles.json` | `role-technical-architect` tools 补 `builtin.work.project.show` |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/tools/builtin/project-tool-handler.service.spec.ts`（新增） | 覆盖项目+成员+bot 返回、admin 标记、seat claim 解析、relayed 身份优先、admin 不在 memberIds 兜底、缺 projectId、后端 403 透传 |
| `app/backend/apps/agents/src/modules/tools/tool-execution-dispatcher.service.spec.ts` | 适配新增构造参数，新增 project.show 路由用例 |

### 数据库 / Schema

无 schema 变更（复用 `projects` / `u_employees` / `agent_bots` / `seat_claims`）。

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过（单测）
- 验证说明：
  - Jest：`project-tool-handler.service.spec.ts` + `tool-execution-dispatcher.service.spec.ts` 共 2 套件 / 13 用例全绿；`apps/agents/src/modules/tools` 全部套件中仅既有 `meeting-tool-handler.service.spec.ts` 2 个无关用例失败（未改动 meeting 相关代码）。
  - ESLint：全部改动文件无告警。
  - TypeScript：`tsc -p tsconfig.json --noEmit` 仅剩既有无关错误（`mcp-client.controller.ts` TS4053）。

## 5. 踩坑记录

- `builtin/` 目录比 `tools/` 深一层，员工 schema 相对路径需 `../../../../../../src/shared/...`（6 层），误写 7 层会 TS2307。
- 根后端 `GET /projects/:id` 对「无用户上下文」按内部调用跳过校验，但 `InternalApiClient.buildSignedHeaders` 会默认签出 `agents-service` 员工上下文；因此必须显式传真实员工身份，否则会被当作非成员拒绝（也保证非成员 fail-closed）。
- `tool.controller` 在 agent-api-key 模式下会把 `actor.employeeId` 回退为 `agentId`，解析身份时需排除该回退值，再查 `seat_claims` 得到 bot 认领员工。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
