# Requirement: REQ-0163_AGENT_DESCRIPTION_REMOVAL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0163 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_DESCRIPTION_REMOVAL_PLAN](../plan/AGENT_DESCRIPTION_REMOVAL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-a0af4da9-c17a-4630-8870-999f559f37a8 |
| 状态 | done |
| 创建日期 | 2026-11-28 |
| 最后更新 | 2026-11-28 |

## 2. 需求描述

### 2.1 背景

`Agent.description` 字段缺少明确标准，主要作为身份 Prompt 的一部分注入，消费点分散（前端展示/表单、模糊搜索、5 处身份注入、创建默认值、种子数据）。自由文本描述既增加 Bot 编辑维护成本，又让身份 Prompt 注入依赖一段无标准的内容。

### 2.2 目标

删除 `Agent.description` 字段，身份注入统一以 `systemPrompt` 为首要来源；`systemPrompt` 为空时以角色化模板 `我是 {name}，角色 {roleName}（{roleCode}）。{role.description}` 兜底。

### 2.3 验收条件

- [ ] `agent.schema.ts`、`src/shared/types.ts`、`frontend/src/types/index.ts` 三处不再定义 `description` 字段
- [ ] 前端创建/编辑表单无「描述」输入项；列表卡片、详情页头部、基础信息 Tab 不再展示描述
- [ ] 后端模糊搜索不再匹配 `description`；前端搜索提示去除「描述」
- [ ] 身份注入 5 处（connector-session / llm-proxy / internal.connector / identity-aggregation / identity-kernel.renderer）不再引用 `agent.description`
- [ ] `systemPrompt` 为空时，后端创建与前端创建/编辑均自动填入 `我是 {name}，角色 {roleName}（{roleCode}）。{role.description}`
- [ ] MCP profile 的 `description` 兜底仅使用 `profile.description`（角色级）
- [ ] 创建默认值、专属助理创建（employee.service）、模型管理种子（seed-runner）不再写入 `description`

## 3. 技术方案摘要

- **删字段**：删除 schema `@Prop({required:true}) description`、shared `Agent` 与前端 `Agent` 类型中的 `description`。
- **身份注入统一**：
  - 原生路径：`IdentityContextBuilder` 已注入 `systemPrompt`；`identity-aggregation.service.ts` 删除「描述」行，`identity-kernel.renderer.ts` 删除描述抽取。
  - connector 路径：`connector-session.service.ts` / `llm-proxy.service.ts` / `internal.connector.ts` 去掉 `{description}`，改为注入 `systemPrompt`（实现时确认注入位置，避免与 Rock 客户端 system prompt 重复）。
  - MCP profile：`agent-role.service.ts:647` 兜底改为 `profile.description`。
- **默认值角色化**：`agent.service.ts` 创建时 `systemPrompt` 空值兜底改为角色化模板（按 `roleId` 解析 `roleName` / `role.description`）；前端表单 `systemPrompt` 为空时自动填入同款模板。
- **搜索/创建/种子清理**：`agent.service.ts` 搜索正则、`employee.service.ts` 专属助理创建、`seed-runner.ts` + `model-management-agent.constants.ts` 去掉 description。

### 影响范围

- **后端**：见上（schema/service/身份注入/connector/种子）
- **前端**：表单、卡片、详情、搜索提示
- **数据库**：`agents` 集合历史数据可选 `$unset`
- **API**：Agent 接口契约去掉 `description`

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0163_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- connector 路径当前不注入 `systemPrompt`，属本次新增行为，需重点验证 Rock LLM relay 场景。
- CTO 自动化 service 的 `description` 正则由 REQ-0164 一并删除。
