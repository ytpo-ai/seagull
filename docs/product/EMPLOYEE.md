# 员工 / 团队管理 产品设计（foundation/employee）

> 所属 1 级模块：`foundation`
> 2 级功能：`foundation/employee`（员工档案 + 部门/岗位组织数据；邀请与密码重置作为成员开通闭环并入本功能）
> 状态：✅ 已确认（2026-11-28，随「团队管理页优化」落地）
> 关联：`DECISIONS.md` · `ENUMS_AND_STATES.md` §1/§2 · `docs/feature/FOUNDATION_EMPLOYEE.md` · `docs/plan/TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN.md`

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `foundation/employee`（含 `foundation/invitation`） |
| Agent Name | dsh |
| Agent Session | session-71b07511-aa3b-44be-bc76-de53a48f1f31 |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 1. 定位

团队管理是组织「成员」的管理中枢：维护**部门、岗位**两个组织数据维度与**人类员工档案**，并通过**邀请链接 / 重置链接**完成成员自助开通与密码管理。前端入口为「团队管理」页（原「人力资源」，路由 `/hr`）。

一句话：为组织管理员提供「组织数据 + 成员档案 + 成员开通」的统一管理能力；普通成员只读。

## 2. 确定性事实（枚举 / 状态机 / 字段）

### 2.1 数据实体

| 实体 | 集合 | 关键字段 |
|------|------|----------|
| 部门 Department | `u_departments` | `name`（唯一）、`description` |
| 岗位 Position | `u_positions` | `name`（唯一）、`code`（唯一，用于专属助理岗位继承）、`description` |
| 员工 Employee | `u_employees` | `type`、`name`（用户名/姓名）、`email`、`tier`、`departmentId`、`positionId`、`status`、`passwordHash`、`exclusiveAssistantAgentId` 等 |
| 邀请 Invitation | `u_invitations` | `code`（≥10 随机）、`name`、`email`、`tier`、`departmentId`、`positionId`、`linkToken`、`expiresAt`、`status`、`employeeId` |
| 密码重置 PasswordReset | `u_password_resets` | `employeeId`、`email`、`token`（唯一）、`expiresAt`、`usedAt` |

### 2.2 枚举取值

| 事实 | 权威取值 | 来源 | 状态 |
|------|----------|------|------|
| EmployeeType（员工类型） | `human`（仅此一种，Agent 身份已移除） | 2026-11-15 确认 | ✅ |
| EmployeeTier（员工层级/身份） | `admin（管理员）/ employee（普通成员）` | 2026-11-15 确认，D-037 | ✅ |
| EmployeeStatus（员工状态） | `active / probation / terminated / on_leave / suspended`，**默认 `active`** | 2026-11-15 / 2026-11-28 确认 | ✅ |
| InvitationStatus（邀请状态） | `pending / accepted / expired / cancelled` | 2026-11-15 确认 | ✅ |
| 岗位 code（初始种子） | `management / product / engineering / design / operations / marketing / hr_admin / finance` | 历史 8 岗位 slug，2026-11-28 落种子 | ✅ |

### 2.3 字段 / 约束

| 事实 | 权威取值 | 来源 | 状态 |
|------|----------|------|------|
| 员工/邀请表单字段 | 用户名(name) / 邮箱(email) / 身份(tier) / 部门(departmentId) / 岗位(positionId)；**不再有角色(role)字段** | 2026-11-28 确认 | ✅ |
| 部门/岗位选择 | 从数据列表**下拉选择**，禁止手填 id | UI.md §5.2 | ✅ |
| 邀请码 | ≥10 位随机（实现为 16 位，crypto 随机，唯一） | 2026-11-28 确认 | ✅ |
| 密码规则 | ≥8 位，且包含大写字母 + 小写字母 + 数字（符号可选） | 2026-11-28 确认 | ✅ |
| 邀请链接 | `{origin}/invite/{code}?token={linkToken}` | 2026-11-28 确认 | ✅ |
| 重置链接 | `{origin}/reset-password/{token}` | 2026-11-28 确认 | ✅ |

### 2.4 派生语义

| 事实 | 权威取值 | 来源 | 状态 |
|------|----------|------|------|
| 「接受邀请」判定 | **是否已设置密码**（`passwordHash` 存在 → `passwordSet === true`） | 2026-11-28 确认 | ✅ |
| 「未接受邀请」 | `passwordSet === false` 的**派生态**，非独立 status；员工 status 仍为 `active` | 2026-11-28 确认 | ✅ |

## 3. 状态机 / 流转

- **员工**：创建即 `active`（无试用期）；未设密码时展示「未接受邀请」，设密码后转为「活跃」。
  - `active ⇄ probation / on_leave / suspended / terminated`（编辑里可选，破坏性流转需二次确认）。
- **邀请**：`pending → accepted`（设密码时）/ `expired`（超时自动标记）/ `cancelled`（管理员取消）。
  - `pending` 可 `resend`（重置过期时间 + 换新 `linkToken`）。
  - 接受前保持 `pending` 且不递增 `usedCount`，允许「设密码前关页面后重进」。
- **密码重置**：生成 token（24h 有效）→ 员工通过链接设新密码 → `usedAt` 标记已用（单次有效）。

## 4. 边界与不做的事

- 本功能负责：部门/岗位组织数据维护、员工档案维护、邀请链接/重置链接的开通与密码管理、成员读写的**管理员权限门禁**。
- 本功能不负责：
  - 专属助理自动创建与绑定（属 `agent/agent_bot` 既有能力，创建员工时 best-effort 触发，见 REQ-012）。
  - 员工绩效/KPI 考核（属 `hr/hr_kpi`）。
  - 部门/岗位删除的引用级联校验（当前仅二次确认，不做关联员工清理）。
- 历史 `EmployeeRole` / `InvitationRole` 已废弃，不再写入；管理员判定兼容历史 `role ∈ {founder, co_founder, ceo, cto}`。

## 5. 关联

- feature 文档：`docs/feature/FOUNDATION_EMPLOYEE.md`
- 计划：`docs/plan/TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN.md`（PLAN-0274）
- 需求：`docs/requirement/REQ-0161_DEPARTMENT_POSITION_ENTITIES.md`、`docs/requirement/REQ-0162_TEAM_MEMBER_INVITE_FLOW.md`
- 开发：`docs/development/REQ-0161_DEVELOPMENT.md`、`docs/development/REQ-0162_DEVELOPMENT.md`
- 决策：D-037（员工层级 2 级 admin/employee）
- 真相源：`ENUMS_AND_STATES.md` §1 员工 / §2 邀请
- UI 描述：暂未拆分 `docs/product/ui/`（当前以 feature 文档 + `docs/rules/UI.md` 为准）
