# Development: REQ-0165_PROJECT_MEMBER_BOT_ROLE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0165_DEVELOPMENT |
| 关联 Requirement | [REQ-0165_PROJECT_MEMBER_BOT_ROLE](../requirement/REQ-0165_PROJECT_MEMBER_BOT_ROLE.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN](../plan/TOOL_AUTH_UNIFY_BOT_PROJECT_KEY_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-2008314b-53d9-42fc-ab61-d6ebb0bf4554 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

补齐「项目成员 + bot 项目角色 + 独占绑定」数据模型：`project` 新增 `memberIds`（`adminIds` 为成员内管理员子集），`agent` 新增 `projectRole: 'manager' | 'member'`，并把 `agent.projectId` 语义收紧为项目独占（设项目后不可再分配其他项目，除非显式解绑）。认领/绑定（SeatClaim）增加「项目专属 bot 只能被本项目成员认领」校验。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/shared/schemas/project.schema.ts` | 新增 `memberIds` 字段 + 索引 |
| `app/backend/apps/agents/src/schemas/agent.schema.ts` | 新增 `projectRole`（manager/member，默认 member） |
| `app/backend/src/shared/types.ts` | `Agent` 接口新增 `projectRole` |
| `app/backend/src/modules/projects/projects.service.ts` | 新增成员管理（addMember/removeMember/listMembers）+ bot 角色设置（setAgentProjectRole）；`assignAgent` 强制独占；`getAccessibleProjectIds` 纳入 memberIds；响应含 memberIds |
| `app/backend/src/modules/projects/projects.controller.ts` | 新增成员管理端点 + bot 角色端点 |
| `app/backend/src/modules/projects/dto/project.dto.ts` | `memberIds` / `projectRole` / `AddMemberDto` |
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | create/update 归一 projectRole + projectId 独占校验 |
| `app/backend/apps/agents/src/modules/connectors/seat-claim/seat-claim.service.ts` | `claim` 前校验员工 ∈ 项目成员（经 InternalApiClient.listProjects） |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/types/index.ts` | `Project.memberIds`、`Agent.projectRole`、DTO 字段 |
| `app/frontend/src/services/projectService.ts` | 成员管理 + bot 角色接口封装 |
| `app/frontend/src/pages/ProjectDetail.tsx` | 新增「成员」Tab、成员管理、Agents Tab 显示/切换项目角色 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `projects.memberIds` | 项目成员（adminIds ⊆ memberIds） |
| `agents.projectRole` | 项目内角色 manager/member |

## 4. 验证结果

- [x] TypeCheck 通过（`nest build legacy` / `nest build agents` / 前端 `tsc --noEmit`）
- 验证说明：`assignAgent` 独占、成员管理、角色设置均通过编译校验；前端成员 Tab 可加/移除成员。

## 5. 踩坑记录

- `agent.service.ts updateAgent` 中 projectRole 清除需用 `$unset`（Mongoose enum 默认值会干扰 null），与既有 apiKeyId 清除保持一致。
- 存量项目 `memberIds` 为空但 `adminIds` 有值：认领校验走 `listProjects(employeeId)`（根后端 `$or: [{adminIds},{memberIds}]`），天然兼容存量数据。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
