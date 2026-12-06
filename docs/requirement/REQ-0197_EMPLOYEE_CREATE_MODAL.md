# Requirement: REQ-0197_EMPLOYEE_CREATE_MODAL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0197 |
| 所属 Feature | [FOUNDATION_EMPLOYEE](../feature/FOUNDATION_EMPLOYEE.md) |
| 所属 Plan | [EXCLUSIVE_ASSISTANT_LIFECYCLE_TEMPLATE_PLAN](../plan/EXCLUSIVE_ASSISTANT_LIFECYCLE_TEMPLATE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e38d18f9-c6b0-4ef4-9a7e-7d8be995a3f4 |
| 状态 | in-review |
| 创建日期 | 2026-12-01 |
| 最后更新 | 2026-12-01 |

## 2. 需求描述

### 2.1 背景

添加员工当前为右侧抽屉（Sheet），无「同步创建助理」控制，也无法预知将使用的模版助理。

### 2.2 目标

1. 添加员工表单由右侧抽屉改为居中弹窗（Dialog）。
2. 新增「同步创建助理」勾选项（默认勾选），取消时 `syncAssistant=false`。
3. 勾选项下展示将使用的模版助理：岗位匹配 → 全局模版 → 默认配置，随岗位变化实时刷新。

### 2.3 验收条件

- [ ] 添加员工为居中弹窗，非右侧抽屉。
- [ ] 「同步创建助理」默认勾选；取消后提交 `syncAssistant=false`。
- [ ] 勾选时展示「将使用的模版助理：{名称}（岗位/全局/默认配置）」；未选岗位或改岗位后实时刷新。

## 3. 技术方案摘要

- `EmployeeManagement.tsx`：`EmployeeFormSheet` 改用居中 Dialog（基于 headless Dialog），保留表单字段；新增 `syncAssistant` 状态与 checkbox；监听 `positionId` 变化调用模版解析接口。
- `employeeService.ts`：`createEmployee` 透传 `syncAssistant`；新增 `resolveAssistantTemplate(positionId)`。
- `types`：`CreateEmployeeDto` 增 `syncAssistant`；新增模板解析返回类型。

### 影响范围

- **前端**：`EmployeeManagement.tsx`、`employeeService.ts`、`types`。
- **API**：消费 `POST /employees`（`syncAssistant`）与 `GET /employees/assistant-template/resolve`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0197_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0196 的模版解析端点。
