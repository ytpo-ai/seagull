# Requirement: REQ-0162_TEAM_MEMBER_INVITE_FLOW

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0162 |
| 所属 Feature | [FOUNDATION_EMPLOYEE](../feature/FOUNDATION_EMPLOYEE.md) |
| 所属 Plan | [TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN](../plan/TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-71b07511-aa3b-44be-bc76-de53a48f1f31 |
| 状态 | in-review |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

现有员工/邀请流程字段混乱（role 历史遗留）、邀请码过短、邀请链接路由断裂、创建员工不产生邀请、默认试用期，且「接受邀请」语义不清晰。

### 2.2 目标

统一员工/邀请字段（用户名/邮箱/管理员or普通成员/部门/岗位，去掉角色）；邀请码 10+ 随机并展示可复制邀请链接；通过邀请链接登录并强制未设密码用户设置密码（接受邀请 = 设置密码）；创建员工自动生成邀请；默认活跃态并展示「未接受邀请」；存量数据迁移至 `u_` 前缀集合。

### 2.3 验收条件

- [ ] 菜单「人力资源」→「团队管理」；「邀请管理」tab →「邀请加入」。
- [ ] 员工/邀请表单字段为：用户名、邮箱、管理员/普通成员、部门、岗位（无角色字段）。
- [ ] 邀请码为 10 位以上随机且唯一；邀请列表展示可复制邀请链接。
- [ ] 创建员工自动生成一条待处理邀请记录；员工未接受邀请时卡片展示「未接受邀请」+ 复制邀请链接图标（仅 icon）。
- [ ] 员工/邀请默认 `active` 状态。
- [ ] 邀请链接 `/invite/:code?token=` 可登录；未设密码时进入系统后弹出不可关闭的「设置密码」弹窗，设置成功后标记邀请 accepted。
- [ ] 存量 `employees`/`invitations` 迁移至 `u_employees`/`u_invitations`（幂等）。

## 3. 技术方案摘要

- `Employee`/`Invitation` schema：`collection` 改 `u_` 前缀；`departmentId`/`positionId` 关联；`tier`(admin/employee) 替代 role；邀请码改 10+ 随机；默认 `active`；Employee 响应透出 `passwordSet`。
- 邀请闭环：`POST /invitations/login`（校验 + 找/建员工 + 签发 JWT + `needsPassword`）、`POST /auth/set-initial-password`（设密码 + 标记 accepted）。
- 前端：`App.tsx` 注册 `/invite/:code`；`Register.tsx` 读 path code；`Layout.tsx` 增加阻塞式设密码弹窗；邀请链接用 `window.location.origin` 拼接。

### 影响范围

- **后端**：employees / invitations / auth 模块。
- **前端**：`EmployeeManagement.tsx`、`Register.tsx`、`Layout.tsx`、`App.tsx`、services。
- **数据库**：`employees`→`u_employees`、`invitations`→`u_invitations` 迁移。
- **API**：`/invitations/login`、`/auth/set-initial-password`、`/auth/me`(含 passwordSet)。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0162_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 旧 `position` 枚举值 / `departmentId` 自由文本不做转换（旧记录回退「未设置」）。
- 依赖 REQ-0161 的部门/岗位实体。
