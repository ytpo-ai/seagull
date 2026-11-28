# Plan: TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0274 |
| 所属 Feature | [FOUNDATION_EMPLOYEE](../feature/FOUNDATION_EMPLOYEE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-71b07511-aa3b-44be-bc76-de53a48f1f31 |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-11-28 |

## 2. 背景

「人力资源」页（路由 `/hr`，`EmployeeManagement.tsx`）当前功能不完整且不符合 UI 规范：部门是自由文本、岗位是硬编码枚举、邀请码仅 6 位且邀请链接路由断裂（`/invite/:code` 未注册）、员工默认试用期、创建员工不产生邀请记录、邀请表单仍使用历史 role 字段。需要将其重构为「团队管理」，补齐部门/岗位数据维护能力、完善邀请闭环（邀请链接登录 + 设密码即接受）。

## 3. 目标

1. 菜单「人力资源」改名「团队管理」。
2. 新增「部门编辑」「岗位编辑」两个 tab，提供完整 CRUD；创建员工时部门/岗位从数据列表下拉选择。
3. 「邀请管理」改名「邀请加入」，邀请码改为 10 位以上随机，列表展示可复制的邀请链接。
4. 邀请链接登录后，检测是否已设置密码（接受邀请 = 设置密码），未设置则弹不可关闭的设密码弹窗阻塞操作。
5. 员工/邀请表单字段统一为：用户名 / 邮箱 / 管理员or普通成员 / 部门 / 岗位（去掉角色字段）。
6. 创建员工自动生成邀请记录；员工未接受邀请时卡片展示复制邀请链接图标。
7. 员工/邀请默认活跃状态；未接受邀请显示「未接受邀请」。
8. 成员相关数据表统一 `u_` 前缀（`u_employees`/`u_invitations`/`u_departments`/`u_positions`），迁移存量 `employees`/`invitations` 数据。

## 4. 执行步骤

1. [ ] 新增 Department / Position 实体 + 模块（CRUD），注册 `app.module.ts`，数据表 `u_departments` / `u_positions`。
2. [ ] 重构 Employee / Invitation schema：`departmentId`/`positionId` 关联、`tier` 替代 role、邀请码 10+ 随机、默认 `active`、集合名 `u_employees`/`u_invitations`；迁移存量数据。
3. [ ] 邀请链接登录闭环：修复 `/invite/:code` 路由、`invitations/login`、`auth/set-initial-password`、`passwordSet` 透出；前端阻塞式设密码弹窗。
4. [ ] 前端「团队管理」页重构：菜单改名、部门/岗位 tab、员工/邀请表单下拉选择、邀请 tab 显示可复制邀请链接、员工卡复制链接图标与「未接受邀请」态。
5. [ ] 按 UI.md 合规重构触及页面（语义色、统一组件、四态、二次确认、去 alert/裸 select）。
6. [ ] 测试 + lint/typecheck/build。
7. [ ] 文档（plan/requirement/development + feature 追溯 + dailylog）+ Git 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0161 | 部门与岗位数据实体及 CRUD | [链接](../requirement/REQ-0161_DEPARTMENT_POSITION_ENTITIES.md) | draft |
| REQ-0162 | 员工与邀请流程改造 + 邀请链接登录 + 设密码 + UI 合规 | [链接](../requirement/REQ-0162_TEAM_MEMBER_INVITE_FLOW.md) | draft |

## 6. 关键影响点

- **后端**：新增 departments / positions 模块；改造 employees / invitations / auth 模块。
- **前端**：`EmployeeManagement.tsx`（团队管理页）、`Register.tsx`（邀请页）、`Layout.tsx`（菜单 + 阻塞弹窗）、新增 departmentService / positionService。
- **数据库**：新增 `u_departments` / `u_positions`；`employees`→`u_employees`、`invitations`→`u_invitations` 改名迁移。
- **API**：新增部门/岗位 CRUD；邀请 `create/login` 与 `auth/set-initial-password` 调整。
- **文档**：新增 feature/plan/requirement/development 文档 + 追溯表。

## 7. 风险与依赖

- 岗位由枚举改为 DB 实体，影响「专属助理岗位继承」（`assistantTemplatePosition` 使用岗位 code）；以岗位实体 `code` 种子保留兼容，需回归。
- 邀请链接一次性登录：设密码成功前邀请保持 pending 且 linkToken 不变，允许重进。
- 存量数据迁移：幂等 rename（旧集合存在且新集合不存在才执行）；旧 `position` 枚举值 / `departmentId` 自由文本不做转换（新记录走 id 关联，旧记录回退「未设置」）。

## 8. 备注

- 「用户名」映射为现有 `name` 字段（姓名/用户名），登录仍按邮箱。
- 邀请链接在前端用 `window.location.origin` 拼接，避免写死 `localhost:3000`。
