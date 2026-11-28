# Plan: AGENT_DESCRIPTION_REMOVAL_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0275 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 需求管理 ID |  |
| 所属项目 |  |
| Agent Name | dsh |
| Agent Session | session-a0af4da9-c17a-4630-8870-999f559f37a8 |
| 状态 | done |
| 优先级 | medium |
| 创建日期 | 2026-11-28 |

## 2. 背景

`Agent.description`（`agent.schema.ts` 必填字段）缺少明确标准，主要作为身份 Prompt 的一部分注入，且消费点分散：前端展示/表单、模糊搜索、5 处身份注入、CTO 定位正则、创建默认值、种子数据。自由文本描述既增加 Bot 编辑维护成本，又让身份 Prompt 注入依赖一段无标准的内容。

经调研，`systemPrompt`（bot 自己的 prompt 字段）与角色级 `role.description`（`seed/role.ts` 维护的标准化描述）已能完整承载「我是谁 / 干什么」。因此删除 `description` 字段、把身份注入统一到「`systemPrompt` 优先 + 角色描述兜底」，可让 Bot 编辑更简单、Prompt 注入更清晰。

## 3. 目标

1. 删除 `Agent.description` 字段（schema + 类型 + 表单 + 展示 + 搜索 + 创建默认值 + 种子）。
2. 身份注入统一以 `systemPrompt` 为首要来源；空值时以 `我是 {name}，角色 {roleName}（{roleCode}）。{role.description}` 兜底。
3. 删除 CTO 拟人协作自动化 service（`inner-message-collaboration-automation.service.ts`），消除 description 正则依赖与重复执行隐患。

## 4. 执行步骤

1. [x] 删除 description 字段与类型定义（schema / shared types / frontend types）
2. [x] 身份注入统一为 systemPrompt（connector 路径 + 原生路径 + MCP profile）
3. [x] systemPrompt 空值默认角色化（后端 createAgent + 前端 Create/Edit 表单）
4. [x] 删除 CTO 自动化 service（inner-message-collaboration-automation）
5. [x] 搜索/创建/种子清理（agent.service 搜索、employee 助理创建、seed-runner）
6. [x] 前端展示与表单清理（AgentCard / AgentDetail / BasicInfoTab / 搜索提示）
7. [x] 测试更新 + 数据迁移 + 文档更新

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0163 | 删除 Agent.description 并统一身份注入为 systemPrompt | [链接](../requirement/REQ-0163_AGENT_DESCRIPTION_REMOVAL.md) | in-progress |
| REQ-0164 | 删除 CTO 拟人协作自动化 service | [链接](../requirement/REQ-0164_CTO_AUTOMATION_REMOVAL.md) | draft |

## 6. 关键影响点

- **后端**：`agent.schema.ts`、`agent.service.ts`、`agent-role.service.ts`、`connector-session.service.ts`、`llm-proxy.service.ts`、`internal.connector.ts`、`identity-aggregation.service.ts`、`identity-kernel.renderer.ts`、`employee.service.ts`、`seed-runner.ts`、`model-management-agent.constants.ts`、`inner-message-collaboration-automation.service.ts`、`inner-message.module.ts`
- **前端**：`types/index.ts`、`AgentCard.tsx`、`AgentDetail.tsx`、`BasicInfoTab.tsx`、`CreateAgentModal.tsx`、`EditAgentModal.tsx`、`AgentListHeader.tsx`
- **数据库**：`agents` 集合删除 `description` 字段（迁移脚本）
- **API**：Agent 创建/更新/查询接口不再返回 `description`（契约变更）
- **文档**：`AGENT_BOT.md`、`INNER_MESSAGE.md`、`AGENT_RUNTIME.md`

## 7. 风险与依赖

- connector 路径当前不注入 `systemPrompt`（grep 无命中），需在实现时确认注入位置，以及是否与 Rock 客户端自带 system prompt 冲突/重复。
- 删除 CTO 自动化 service 会移除「拟人 CTO 派发/汇报」行为（真实触发 Agent 执行），需确认无业务依赖。
- 历史数据仍残留 `description` 字段，可选迁移清理（`$unset`）。

## 8. 备注

- 调研详情见 session 讨论：身份注入 5 处消费点、CTO 定位、角色级 description 兜底（`agent-role.service.ts:647`）、原生路径经 identity memo → identity-kernel 的间接消费。
