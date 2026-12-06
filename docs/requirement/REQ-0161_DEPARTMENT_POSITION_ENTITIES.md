# Requirement: REQ-0161_DEPARTMENT_POSITION_ENTITIES

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0161 |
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

组织「部门」「岗位」目前没有独立数据实体：部门是员工上的自由文本 `departmentId`，岗位是 `shared/position.ts` 硬编码枚举。这导致无法维护组织数据，创建员工时只能手填/选固定值。

### 2.2 目标

新增部门、岗位两个 DB 实体及完整 CRUD 能力；在「团队管理」页提供「部门编辑」「岗位编辑」两个 tab；创建员工时部门/岗位从数据列表下拉选择。

### 2.3 验收条件

- [ ] 存在 `u_departments` / `u_positions` 集合，提供 list / create / update / delete 接口。
- [ ] 团队管理页含「部门编辑」「岗位编辑」tab，支持增删改查（含空态/加载/错误态、删除二次确认）。
- [ ] 部门/岗位列表展示 name，不展示 id；岗位支持排序/筛选基础能力。
- [ ] 创建员工时「部门」「岗位」为下拉选择器，选项来自对应数据列表，含「未设置」默认项。

## 3. 技术方案摘要

- 新增 `department.schema.ts`（`collection: 'u_departments'`）、`position.schema.ts`（`collection: 'u_positions'`）。
- Position 含 `code`（唯一），以历史 8 个岗位 slug 作为初始种子，保证「专属助理岗位继承」（`assistantTemplatePosition` 按 code）不中断。
- 新增 `departments`、`positions` 模块（controller/service/module），注册进 `app.module.ts`。
- 前端新增 `departmentService.ts` / `positionService.ts`。

### 影响范围

- **后端**：新增 departments / positions 模块 + schemas；`app.module.ts` 注册。
- **前端**：`EmployeeManagement.tsx` 新增两个 tab；新增 services。
- **数据库**：新增 `u_departments` / `u_positions`。
- **API**：`/departments`、`/positions` CRUD。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0161_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 部门/岗位名称唯一约束；删除前需提示可能影响已关联员工（暂不做引用级联，仅二次确认）。
