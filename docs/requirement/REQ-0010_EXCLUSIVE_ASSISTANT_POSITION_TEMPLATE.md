# Requirement: REQ-0010_EXCLUSIVE_ASSISTANT_POSITION_TEMPLATE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-006 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN](../plan/EXCLUSIVE_ASSISTANT_BOT_MANAGEMENT_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |

## 2. 需求描述

### 2.1 背景

专属助理当前按全局默认配置生成，未继承人类员工岗位；Bot 管理缺少「助理模版」能力；未绑定助理的员工缺少前端生成入口。

### 2.2 目标

1. 新增岗位枚举 `Position`（与 EmployeeRole、4 级职级解耦），员工与 Agent 落 `position` 字段。
2. 专属助理生成时继承人类员工岗位（找该岗位助理模版继承配置；无模版回退默认），职级恒为 `executor`。
3. 专属助理角色 Bot 可被选为某岗位「助理模版」，每岗位至多一个模版 Bot。
4. 未绑定专属助理的员工列表项展示「生成助理」按钮，按岗位生成。

### 2.3 验收条件

- [ ] 员工可设置 `position`（8 个草案取值之一）；Agent 带 `position`。
- [ ] 生成专属助理后：`roleId=human-exclusive-assistant`、`tier=executor`、`position=员工岗位`；存在该岗位模版时继承模版的 model/capabilities/tools/systemPrompt/personality。
- [ ] `POST /agents/:id/assistant-template` 仅专属助理角色可设；同岗位第二模版被拒（Conflict）；`DELETE` 可取消。
- [ ] 员工列表未绑定助理时显示「生成助理」，点击后完成绑定。

## 3. 技术方案摘要

- `src/shared/position.ts`：`POSITIONS` 常量 + `Position` 类型 + 校验/规范化。
- `employee.schema.ts` / `agent.schema.ts`：加 `position`；`agent.schema.ts` 加 `assistantTemplatePosition`（partial unique 索引）。
- `employee.service.ts` `createAndBindExclusiveAssistant`：读员工岗位 → 查模版 Bot → 继承配置（名称仍为「XX 的专属助理」，roleId/tier/position 固定）。
- `agent.controller.ts`/`agent.service.ts`：`POST/DELETE /agents/:id/assistant-template`，校验 roleCode、唯一性。
- 前端：员工表单岗位下拉、员工列表「生成助理」按钮、Agents 页专属助理卡片「设为岗位模版」动作。

### 影响范围

- **后端**：`src/shared/position.ts`、`employee.schema/service`、`apps/agents/.../agent.schema/service/controller`。
- **前端**：`EmployeeManagement.tsx`、`Agents.tsx`、`components/agents/*`、`services/employeeService`、`services/agentService`、`types`。
- **数据库**：`employees.position`、`agents.position`、`agents.assistantTemplatePosition`。
- **API**：`POST/DELETE /agents/:id/assistant-template`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0010_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 岗位枚举取值见 plan §8（工作草案，待产品确认）。
- 专属助理 roleCode = `human-exclusive-assistant`（roleId `role-human-exclusive-assistant`）。
