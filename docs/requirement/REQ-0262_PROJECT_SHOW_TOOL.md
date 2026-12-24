# Requirement: REQ-0262_builtin.work.project.show 工具

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0262 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-a624c962-1bff-4752-8ff0-5081c0dff521 |
| 状态 | draft |
| 创建日期 | 2026-12-24 |
| 最后更新 | 2026-12-24 |

## 2. 需求描述

### 2.1 背景

创建任务时需指定「负责人（assignee，人类员工 ID）」与「执行 bot（executorId）」，但当前没有 MCP 工具能一次性拿到「项目基础信息 + 成员列表 + 可用 bot 列表」：项目成员只有 legacy 后端 `GET /projects/:id/members` 端点（返回裸 ID 无姓名）、无 MCP 工具暴露；bot 能力查询散落在 `agent.bot.list`。专属助理编排（规则 B 指定负责人 / 规则 C 选项目 bot）与人工建任务都缺一个「项目上下文」入口。

### 2.2 目标

新增 `builtin.work.project.show` 工具：入参 `projectId`，返回该项目的基础信息、成员列表（带姓名，区分管理员）、可用 bot 列表（项目专属 + 全局，带能力），供创建任务 / 编排选人使用。

### 2.3 验收条件

- [ ] `project.show(projectId)` 返回项目基础信息（id/name/slug/description）。
- [ ] `members` 返回成员列表，每条含 `employeeId` + `name` + `isAdmin`（adminIds 置 true）。
- [ ] `bots` 返回可用 bot 列表：`isActive=true` 且 `projectId` 为该项目 / 空（全局）的 bot，每条含 `id`/`no`/`name`/`capabilities`/`projectId`/`source`（`project`|`global`）。
- [ ] 专属助理 + 管理 bot 挂载该工具后可正常调用。
- [ ] 不存在的 projectId 报错；非项目成员越权查询被后端拒（复用 `GET /projects/:id` 的成员校验）。

## 3. 技术方案摘要

**返回结构契约**：

```json
{
  "id": "…", "name": "…", "slug": "…", "description": "…",
  "members": [{ "employeeId": "…", "name": "…", "isAdmin": true }],
  "bots": [{ "id": "…", "no": "…", "name": "…", "capabilities": ["…"], "projectId": "…", "source": "project" }]
}
```

**实现**：

- `ProjectToolHandler.show(projectId)`：
  1. `InternalApiClient.getProject(projectId)` 拿 `ProjectResponse`（id/name/slug/description/adminIds/memberIds）。
  2. `Employee` model 查 `id ∈ memberIds` 拿 `name`，组装 `members`（`isAdmin = adminIds.includes(id)`）。
  3. `Agent` model 查 `isActive=true` 且 `projectId ∈ {该项目, null, '', 不存在}`，组装 `bots`（`source = projectId===该项目 ? 'project' : 'global'`）。
- `InternalApiClient.getProject(projectId)` → `GET /projects/:id`（复用 `callApi` + 签名上下文，端点本身带成员访问校验）。
- 注册到 `builtin-tool-catalog.ts` / `builtin-tool-definitions.ts`，dispatcher 加路由，tool.module 注册 provider。
- `roles.json` 给专属助理 + 管理 bot 挂 `builtin.work.project.show`。

> 说明：bot 的 `claimed`/`activeSessions` 由 `agent.bot.list`（REQ-0260）提供，`project.show` 聚焦「项目 + 成员 + 可用 bot 清单」。

### 影响范围

- **后端**：`tools/builtin/project-tool-handler.service.ts`（新增）、`internal-api-client.service.ts`、`builtin-tool-catalog.ts`、`builtin-tool-definitions.ts`、`builtin/index.ts`、`tool.module.ts`、`tool-execution-dispatcher.service.ts`。
- **Seed**：`app/data/seed/teams/base/roles.json`（专属助理 + 管理 bot 挂工具）。
- **数据库**：无 schema 变更（复用 projects / employees / agent_bots）。
- **API/工具**：新增 `builtin.work.project.show`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0262_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 legacy 后端 `GET /projects/:id` 端点（已存在，含成员访问校验），`InternalApiClient` 仅补封装。
- 成员姓名解析依赖 `Employee` model（agents 服务已注入，见 `tool.module.ts` forFeature）。
