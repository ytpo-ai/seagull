# Requirement: REQ-0198_ASSISTANT_TEMPLATE_SCOPE_UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0198 |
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

当前专属助理模版仅「岗位」一维（`assistantTemplatePosition`），无「全局」模版；设置入口内嵌在编辑弹窗「岗位模版」下拉。

### 2.2 目标

1. 模版分「全局」（仅 1 个）与「岗位」（每岗 1 个）两级。
2. 专属助理的「编辑」后新增「模版」按钮（卡片菜单 + 详情页菜单），点击弹窗选择「全局 / 岗位列表」。
3. 已占用的全局或岗位选项禁用，并提示「如果全局或岗位已有模版，需先解绑已有模版后再绑定」。

### 2.3 验收条件

- [ ] `Agent.assistantTemplateScope: 'global'|'position'`；全局唯一、每岗位唯一（partial unique 索引）。
- [ ] `POST /agents/:id/assistant-template` 支持 `{ scope: 'global' }` 或 `{ scope: 'position', position }`；已占用报错；`DELETE` 可解绑。
- [ ] 移除编辑弹窗内联「岗位模版」区块。
- [ ] 卡片菜单 + 详情页菜单「编辑」后有「模版」项（仅 `human-exclusive-assistant` 角色显示）。
- [ ] 模版弹窗中，已绑定的全局/岗位选项禁用，并展示提示文案。

## 3. 技术方案摘要

- `agent.schema.ts`：新增 `assistantTemplateScope` 字段；新增全局 partial unique 索引（`scope='global'`）；保留岗位 partial unique 索引（`assistantTemplatePosition`）。
- `agent.service.ts`：`setAssistantTemplate(agentId, { scope, position })`（校验角色 + 唯一性）；`clearAssistantTemplate` 清 `scope` 与 `assistantTemplatePosition`；新增「查询已占用模版」能力。
- `agent.controller.ts`：`POST/DELETE /agents/:id/assistant-template` 参数适配；新增查询已占用端点（或并入现有 agent 列表）。
- 前端：`agentService.setAssistantTemplate(id, { scope, position })`；`AgentCard`/`AgentDetail` 菜单加「模版」；新增 `AssistantTemplateModal` 组件；`types` 增 `assistantTemplateScope`。

### 影响范围

- **后端**：`agents`（schema/service/controller）、`shared/types`。
- **前端**：`AgentCard.tsx`、`AgentDetail.tsx`、`EditAgentModal.tsx`、新增模版弹窗、`agentService.ts`、`types`。
- **数据库**：`agent_bots.assistantTemplateScope` + 索引。
- **API**：`POST/DELETE /agents/:id/assistant-template`（参数变化）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0198_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 既有 `assistantTemplatePosition` 数据缺省 `assistantTemplateScope` 时视为 `position` 模版。
