# Plan: 专属助理创建时机与全局/岗位模版优化

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0284 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) / [FOUNDATION_EMPLOYEE](../feature/FOUNDATION_EMPLOYEE.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-e38d18f9-c6b0-4ef4-9a7e-7d8be995a3f4 |
| 状态 | done |
| 优先级 | medium |
| 创建日期 | 2026-12-01 |

## 2. 背景

当前专属助理在「添加员工」时即创建且 `isActive=true`，员工尚未接受邀请助理就已可用；专属助理模版仅支持「岗位」维度，缺少「全局」模版，且设置入口内嵌在编辑弹窗，不直观。需优化创建时机（接受邀请后才启用）与模版体系（全局 + 岗位）。

## 3. 目标

1. 专属助理在添加员工（含独立邀请首次建员工）时创建，但 `isActive=false`；员工接受邀请（首次设置密码）后 `isActive=true`。
2. 添加员工表单由右侧抽屉改为居中弹窗，新增「同步创建助理」勾选（默认勾选），并展示将使用的模版助理（岗位优先、全局兜底、无则默认）。
3. 模版分「全局（仅 1 个）」与「岗位（每岗 1 个）」两级；设置 UI 改为独立的「模版」按钮 + 弹窗（卡片与详情页均有），已占用的全局/岗位选项禁用并提示。

## 4. 执行步骤

1. [ ] 后端：Agent 模版数据模型升级（`assistantTemplateScope: 'global'|'position'` + 全局/岗位唯一约束 + 查询已占用模版），`setAssistantTemplate`/`clearAssistantTemplate` 支持 scope。
2. [ ] 后端：专属助理创建/启用链路改造（创建 `isActive=false`、`findAssistantTemplate` 岗位→全局→默认、`syncAssistant` 开关、模版解析端点、接受邀请启用；补齐独立邀请首次建员工路径）。
3. [ ] 前端：添加员工表单抽屉→弹窗，加「同步创建助理」勾选 + 模版预览展示。
4. [ ] 前端：模版设置 UI 改造（移除编辑弹窗内联「岗位模版」，卡片/详情菜单加「模版」按钮 + 独立弹窗，已占用项禁用 + 提示）。
5. [ ] 前端：service/types 对齐（`setAssistantTemplate` scope、`syncAssistant`、模版解析）。
6. [ ] 测试 + 文档更新 + lint/build/typecheck + 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0196 | 专属助理创建时机与启用（isActive=false → 接受邀请启用；独立邀请补建；syncAssistant 开关；模版解析端点） | [链接](../requirement/REQ-0196_ASSISTANT_LIFECYCLE_ENABLE.md) | draft |
| REQ-0197 | 添加员工弹窗改造（抽屉→弹窗 + 同步创建助理勾选 + 模版预览） | [链接](../requirement/REQ-0197_EMPLOYEE_CREATE_MODAL.md) | draft |
| REQ-0198 | 模版机制升级（全局 + 岗位）+ 模版设置 UI（按钮 + 弹窗 + 占用禁用） | [链接](../requirement/REQ-0198_ASSISTANT_TEMPLATE_SCOPE_UI.md) | draft |

## 6. 关键影响点

- **后端**：`employees`（employee.service/controller）、`auth`（setInitialPassword）、`agents`（agent.service/controller/schema）、`shared`（types/position）。
- **前端**：`EmployeeManagement.tsx`（表单弹窗化）、`AgentCard.tsx`、`AgentDetail.tsx`、新增模版弹窗组件、`agentService`/`employeeService`/`types`。
- **数据库**：`agent_bots` 新增 `assistantTemplateScope` 字段 + 全局 partial unique 索引。
- **API**：`POST/DELETE /agents/:id/assistant-template`（参数变化）、`POST /employees`（新增 `syncAssistant`）、新增 `GET /employees/assistant-template/resolve`。
- **文档**：`docs/guide/EXCLUSIVE_ASSISTANT.MD`、feature `AGENT_BOT.md`/`FOUNDATION_EMPLOYEE.md`、requirement/development 文档。

## 7. 风险与依赖

- 全局/岗位唯一约束依赖 MongoDB partial unique 索引，需幂等建索引（启动/seed）。
- 已有 `assistantTemplatePosition` 数据语义迁移：视为 `scope=position`；`assistantTemplateScope` 缺省时按 `assistantTemplatePosition` 是否有值推导。
- 「独立邀请」路径（`auth.service` signup 首次建员工）原先不创建助理，本次补齐，需验证 `isActive=false` 到接受邀请启用的闭环。
- `isActive=false` 的专属助理不应被 Rock 使用：已确认「未接受邀请员工拿不到 connector-key，用不了 Rock」，无需额外过滤。

## 8. 备注

- 全局模版字段命名：`assistantTemplateScope: 'global' | 'position'`。
- 模版解析优先级：岗位模版 → 全局模版 → 默认配置。
