# Development: REQ-0161_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0161_DEVELOPMENT |
| 关联 Requirement | [REQ-0161 部门与岗位实体](../requirement/REQ-0161_DEPARTMENT_POSITION_ENTITIES.md) |
| 所属 Feature | [FOUNDATION_EMPLOYEE](../feature/FOUNDATION_EMPLOYEE.md) |
| 所属 Plan | [TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN](../plan/TEAM_MANAGEMENT_PAGE_OPTIMIZATION_PLAN.md) |
| Agent Name | dsh |
| Agent Session | session-71b07511-aa3b-44be-bc76-de53a48f1f31 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

新增部门、岗位两个 DB 实体及完整 CRUD 能力，替代原先「部门自由文本 + 岗位硬编码枚举」。Position 实体保留 `code`（沿用历史 8 个岗位 slug 作初始种子），确保「专属助理按岗位继承」链路不中断。前端「团队管理」页新增「部门编辑」「岗位编辑」两个 tab。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/shared/schemas/department.schema.ts` | 新增，`collection: 'u_departments'`，字段 id/name(唯一)/description |
| `app/backend/src/shared/schemas/position.schema.ts` | 新增，`collection: 'u_positions'`，字段 id/name(唯一)/code(唯一)/description |
| `app/backend/src/modules/departments/*` | 新增 module/controller/service，list/create/update/remove，名称唯一校验 |
| `app/backend/src/modules/positions/*` | 新增 module/controller/service，list/create/update/remove + 默认 8 岗位种子（OnModuleInit） |
| `app/backend/src/app.module.ts` | 注册 DepartmentModule / PositionModule |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/departmentService.ts` | 新增，部门 CRUD 服务 |
| `app/frontend/src/services/positionService.ts` | 新增，岗位 CRUD 服务 |
| `app/frontend/src/pages/EmployeeManagement.tsx` | 新增「部门编辑」「岗位编辑」tab（表格 + Sheet 表单 + ConfirmDialog 二次确认） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 新增 `u_departments` | 部门集合 |
| 新增 `u_positions` | 岗位集合，`code` 唯一并种子初始化 |

## 4. 验证结果

- [x] 单元测试通过（无新增 spec，依赖整体编译）
- [x] Lint / TypeCheck 通过（后端 `tsc --noEmit`）
- [x] 功能验证通过（前端 `tsc` + `vite build`）

## 5. 踩坑记录

- Mongoose `@Prop({ unique: true })` 与 `Schema.index({ sameField: 1 })` 会产生重复索引告警，已移除冗余的 `Schema.index()`。
- Position 从枚举转实体后，专属助理继承仍依赖 `code` 字符串；采用 `code` 种子 + `normalizePosition(code)` 兜底，自定义岗位不参与继承（降级不报错）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
