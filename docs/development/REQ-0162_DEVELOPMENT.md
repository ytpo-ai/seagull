# Development: REQ-0162_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0162_DEVELOPMENT |
| 关联 Requirement | [REQ-0162 员工与邀请流程改造](../requirement/REQ-0162_TEAM_MEMBER_INVITE_FLOW.md) |
| 所属 Feature | [FOUNDATION_EMPLOYEE](../feature/FOUNDATION_EMPLOYEE.md) |
| 所属 Plan | [TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN](../plan/TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN.md) |
| Agent Name | dsh |
| Agent Session | session-71b07511-aa3b-44be-bc76-de53a48f1f31 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

统一员工/邀请字段（用户名/邮箱/tier/部门/岗位，去掉 role），默认活跃态；创建员工自动生成邀请记录；邀请码改 10+ 随机、列表展示可复制邀请链接；邀请链接登录（`/invite/:code`）后未设密码用户进入系统弹阻塞式「设置密码」弹窗（接受邀请=设置密码）；成员数据表统一 `u_` 前缀并迁移存量数据。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/shared/schemas/employee.schema.ts` | `collection: 'u_employees'`；新增 `positionId`；`status` 默认 `active` |
| `app/backend/src/shared/schemas/invitation.schema.ts` | `collection: 'u_invitations'`；移除 `role`/`InvitationRole`，新增 `tier`/`positionId`/`employeeId` |
| `app/backend/src/shared/utils/random.util.ts` | 新增 `generateInviteCode()`（crypto 随机，≥10 位） |
| `app/backend/src/modules/employees/employee.service.ts` | createEmployee 用 tier/positionId、默认 active、自动生成邀请；updateEmployee 简化 role→tier；`passwordSet` 透出 |
| `app/backend/src/modules/employees/employee.module.ts` | 注入 Position schema + InvitationModule |
| `app/backend/src/modules/invitations/invitation.service.ts` | 邀请码 10+、DTO 用 tier/positionId/employeeId、`linkEmployee`、`markAcceptedByEmployee` |
| `app/backend/src/modules/invitations/invitation.controller.ts` | 移除 accept 端点；validate 响应字段调整 |
| `app/backend/src/modules/auth/auth.service.ts` | 新增 `getProfileFromToken`、`loginViaInvitation`、`setInitialPassword`、`toProfile` |
| `app/backend/src/modules/auth/auth.controller.ts` | 新增 `/auth/invite-login`、`/auth/set-initial-password`；me/verify 透出 passwordSet/tier |
| `app/backend/scripts/migrate/rename-member-collections.ts` | 新增幂等迁移脚本 + npm script |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/pages/EmployeeManagement.tsx` | 团队管理页重写（4 tab、员工卡复制链接/未接受邀请、UI 合规） |
| `app/frontend/src/pages/Register.tsx` | 邀请页改为 `loginViaInvitation`（读 path code + query token） |
| `app/frontend/src/App.tsx` | 注册 `/invite/:code` 路由 |
| `app/frontend/src/components/Layout.tsx` | 菜单改名 + 阻塞式「设置密码」弹窗 |
| `app/frontend/src/services/*` | employee/invitation/auth 类型与方法更新，新增 department/position service |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `employees` → `u_employees` | 集合改名（迁移脚本，幂等） |
| `invitations` → `u_invitations` | 集合改名（迁移脚本，幂等） |
| 邀请 `role` 字段废弃 | 改为 `tier` |

## 4. 验证结果

- [x] 单元测试通过（`jest` employee/auth 2 spec，4 用例）
- [x] Lint / TypeCheck 通过（后端 `tsc --noEmit`）
- [x] 功能验证通过（前端 `tsc` + `vite build`）
- [x] 存量数据迁移执行成功（`employees` 4 条、`invitations` 4 条 → `u_` 前缀）

## 5. 踩坑记录

- 邀请链接此前生成 `/invite/{code}?token=`，但前端只注册了 `/invite` 静态路由且 Register 从 query 取 code，导致链接 404/失效；本次补 `/invite/:code` 路由并从 path 取 code。
- `toProfile` 最初用 `.lean()` 结果强转 `EmployeeDocument` 触发 TS2352，改为结构化入参类型解决。
- 邀请接受前保持 pending 且不递增 usedCount，允许「设密码前关页面后重进」。
- 邀请链接打开时 `/auth/invite-login` 返回 401：gateway（3100）的 `GatewayAuthGuard` 采用 `PUBLIC_PATHS` 白名单，新接口未加入；已在白名单补 `/api/auth/invite-login`。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
