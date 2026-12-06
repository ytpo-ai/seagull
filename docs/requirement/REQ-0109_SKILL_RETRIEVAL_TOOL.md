# Requirement: REQ-0109_SKILL_RETRIEVAL_TOOL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0109 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN](../plan/ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-21 |
| 最后更新 | 2026-11-21 |

## 2. 需求描述

### 2.1 背景

动态检索激活的「取全文」环节需要一个受控通道：LLM 按摘要命中后，用工具取回 skill 全文并注入当前会话。

### 2.2 目标

1. Seagull 新增「按 slug 取 skill 全文」端点，connector-key 鉴权 + 仅限该 agent 绑定池（`Agent.skills`）。
2. Rock 侧新增 `tool-skill-get` DSH 工具，挂到 `assistant` preset，供专属助理按 slug 检索注入。

### 2.3 验收条件

- [ ] LLM 能按 slug 取到绑定池内 skill 的全文（含正文），并进入会话上下文。
- [ ] 请求绑定池外的 skill（或不存在 slug）被明确拒绝，不静默。
- [ ] 缺 key / 未同步 agent 时返回明确错误态。

## 3. 技术方案摘要

- Seagull：`skills` 模块新增按 slug 查询端点，鉴权走 connector key → employeeId → 专属助理 agent → 校验 slug ∈ `Agent.skills`。
- Rock：新增 `tool-skill-get`（DSH 工具）调用上述端点，返回全文；挂载到 `cordis.patch.yml` 的 `assistant` preset。

### 影响范围

- **后端**：`skills` 模块 + connector 鉴权链路。
- **Rock 仓库**：新增 `tool-skill-get` 工具 + `cordis.patch.yml`。
- **API**：新增取 skill 全文端点。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0109_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0108（skill 记录 + `Agent.skills` 绑定池）。
