# Requirement: REQ-0196_ASSISTANT_LIFECYCLE_ENABLE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0196 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [EXCLUSIVE_ASSISTANT_LIFECYCLE_TEMPLATE_PLAN](../plan/EXCLUSIVE_ASSISTANT_LIFECYCLE_TEMPLATE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-e38d18f9-c6b0-4ef4-9a7e-7d8be995a3f4 |
| 状态 | in-review |
| 创建日期 | 2026-12-01 |
| 最后更新 | 2026-12-01 |

## 2. 需求描述

### 2.1 背景

当前添加员工即创建专属助理且 `isActive=true`，员工未接受邀请助理已可用；「独立邀请」首次建员工路径不创建助理。

### 2.2 目标

1. 添加员工时创建专属助理但 `isActive=false`；员工接受邀请（首次设置密码）后 `isActive=true`。
2. 补齐「独立邀请」首次建员工路径：同样创建 `isActive=false` 的专属助理，接受邀请后启用。
3. `createEmployee` 支持 `syncAssistant` 开关（默认 true）。
4. 模版解析优先级：岗位模版 → 全局模版 → 默认配置。

### 2.3 验收条件

- [ ] 添加员工（`syncAssistant=true`，默认）创建的专属助理 `isActive=false`；`syncAssistant=false` 时不创建助理、不落 onboarding。
- [ ] 员工首次设置密码（`setInitialPassword`）成功后，其专属助理 `isActive=true`。
- [ ] 独立邀请首次建员工时创建 `isActive=false` 的专属助理，接受邀请后启用。
- [ ] 新增 `GET /employees/assistant-template/resolve?positionId=` 返回 `{ templateAgentId, templateAgentName, source: 'position'|'global'|'default' }`。
- [ ] 单测覆盖：isActive 翻转、syncAssistant 分支、解析优先级、独立邀请补建。

## 3. 技术方案摘要

- `employee.service.ts`：
  - `createAndBindExclusiveAssistant` 创建时 `isActive:false`；`findAssistantTemplate` 先按 `assistantTemplatePosition`（scope=position）匹配，再找全局模版（scope=global）。
  - `createEmployee` 增 `syncAssistant` 字段，false 时跳过 `provisionOnboarding`。
  - 新增 `resolveAssistantTemplate(positionId)`：positionId → 岗位 code → 岗位模版 → 全局模版 → null，返回来源与模版名。
- `auth.service.ts`：`setInitialPassword` 成功后，读 `employee.exclusiveAssistantAgentId`，`agentClientService.updateAgent(id, { isActive: true })`；独立邀请建员工处调用 `provisionOnboarding`。
- `employee.controller.ts`：新增 `GET /employees/assistant-template/resolve`。

### 影响范围

- **后端**：`employees`（service/controller）、`auth`（service）、`shared/types`。
- **数据库**：无新集合；依赖 `agent_bots.assistantTemplateScope`（REQ-0198）。
- **API**：`POST /employees`（新增 `syncAssistant`）、新增 `GET /employees/assistant-template/resolve`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0196_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0198 的 `assistantTemplateScope` 字段与唯一约束。
