# FOUNDATION_EMPLOYEE 功能文档（成员 / 团队管理）

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `foundation/employee`（含 `foundation/invitation`） |
| 所属 1 级模块 | foundation |
| Agent Name | dsh |
| Agent Session | session-71b07511-aa3b-44be-bc76-de53a48f1f31 |
| 状态 | in-progress |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 1. 功能设计

### 目标

承载组织「成员 / 团队」管理能力：维护部门、岗位两个组织数据维度，管理人类员工档案，并通过邀请链接完成新成员自助开通（设置密码即接受邀请）。前端入口为「团队管理」页（原「人力资源」，路由 `/hr`）。

### 数据结构

| 实体 | 集合名 | 关键字段 |
|------|--------|----------|
| Department（部门） | `u_departments` | `id`、`name`(唯一)、`description`、timestamps |
| Position（岗位） | `u_positions` | `id`、`name`(唯一)、`code`(唯一，种子沿用历史 8 个岗位 slug，供专属助理继承)、`description`、timestamps |
| Employee（员工） | `u_employees` | `id`、`type`、`name`(用户名/姓名)、`email`、`tier`(admin/employee)、`departmentId`、`positionId`、`status`(默认 active)、`passwordHash`、`exclusiveAssistantAgentId` 等 |
| Invitation（邀请） | `u_invitations` | `id`、`code`(≥10 随机)、`name`、`email`、`tier`、`departmentId`、`positionId`、`linkToken`、`expiresAt`、`status`(pending/accepted/expired/cancelled)、`employeeId?` |

### 核心逻辑

- 部门、岗位为组织基础数据，支持完整增删改查；创建/编辑员工、创建邀请时，部门/岗位均从对应数据列表下拉选择（不允许手填 id）。
- 员工与邀请统一使用 `tier`（管理员 / 普通成员）表达身份，不再使用历史 `role`（EmployeeRole / InvitationRole）字段。
- 「接受邀请」的判定标准 = **是否设置密码**（`passwordHash` 是否已存在）。
- 创建员工时自动生成一条待处理邀请记录（按 `employeeId` + `email` 关联）；员工未接受邀请前，卡片展示「未接受邀请」并附复制邀请链接图标。
- 邀请链接登录：`/invite/:code?token=` 校验后签发 JWT 进入系统；若当前员工未设置密码，则弹出**不可关闭**的「设置密码」弹窗阻塞操作，设置成功后标记邀请 accepted。

## 2. 需求追溯

| Plan | Requirement | Development | Fix |
|------|------------|-------------|-----|
| [TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN](../plan/TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN.md) | [REQ-0161 部门与岗位实体](../requirement/REQ-0161_DEPARTMENT_POSITION_ENTITIES.md) | [开发记录](../development/REQ-0161_DEVELOPMENT.md) | — |
| 同上 | [REQ-0162 员工与邀请流程改造](../requirement/REQ-0162_TEAM_MEMBER_INVITE_FLOW.md) | [开发记录](../development/REQ-0162_DEVELOPMENT.md) | — |

## 3. 相关文档

- 规划文档：`docs/plan/TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN.md`
- 需求文档：`docs/requirement/REQ-0161_DEPARTMENT_POSITION_ENTITIES.md`、`docs/requirement/REQ-0162_TEAM_MEMBER_INVITE_FLOW.md`
- 开发总结：`docs/development/REQ-0161_DEVELOPMENT.md`、`docs/development/REQ-0162_DEVELOPMENT.md`
- 技术文档：`docs/technical/`
- API 文档：`docs/api/`

## 4. 相关代码文件

- 后端：
  - `app/backend/src/shared/schemas/department.schema.ts`（新增）
  - `app/backend/src/shared/schemas/position.schema.ts`（新增）
  - `app/backend/src/shared/schemas/employee.schema.ts`
  - `app/backend/src/shared/schemas/invitation.schema.ts`
  - `app/backend/src/modules/departments/`（新增）
  - `app/backend/src/modules/positions/`（新增）
  - `app/backend/src/modules/employees/`
  - `app/backend/src/modules/invitations/`
  - `app/backend/src/modules/auth/`
- 前端：
  - `app/frontend/src/pages/EmployeeManagement.tsx`（团队管理页）
  - `app/frontend/src/pages/Register.tsx`（邀请链接页）
  - `app/frontend/src/components/Layout.tsx`（菜单 + 阻塞设密码弹窗）
  - `app/frontend/src/services/employeeService.ts`、`invitationService.ts`、`departmentService.ts`（新增）、`positionService.ts`（新增）、`authService.ts`
