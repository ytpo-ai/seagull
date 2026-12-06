# Requirement: REQ-0076 任务回执 skill 化 + 自动绑定 agent bot

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0076 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_TASK_RECEIPT_SKILL_PLAN](../plan/ROCK_TASK_RECEIPT_SKILL_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | in-progress |
| 创建日期 | 2026-11-17 |
| 分支 | feat/rock-task-receipt-skill（Seagull）+ rock/connector-client（Rock） |

## 2. 需求描述

### 2.1 背景

任务回执指引硬编码在 `rock-tasks/src/index.ts`，不便扩展。改为正规 Seagull skill：`docs/skill/rock-task-receipt.md` → 同步 `agent_skills` → 绑定 `Agent.skills` → LLM Proxy 注入。

### 2.2 目标

1. 新建 `docs/skill/rock-task-receipt.md`（静态回执指引，含 frontmatter）。
2. 任务执行 bot（非专属助理）创建时自动绑定回执 skill（按 slug `rock-task-receipt` 查 id，`$addToSet` 到 `Agent.skills`）。
3. 重构 `rock-tasks`：删除内联 `RECEIPT_SKILL_CONTENT` / `registerReceiptSkill` / prompt 注入；`taskPrompt` 只保留动态上下文。

### 2.3 验收条件

- [ ] `docs/skill/rock-task-receipt.md` 存在，`/skills/docs/sync` 后 `agent_skills` 有 slug `rock-task-receipt` 记录。
- [ ] 新建非专属助理 agent bot 后，其 `Agent.skills` 自动包含回执 skill id；专属助理不含。
- [ ] `rock-tasks` 不再有内联 `RECEIPT_SKILL_CONTENT` / `registerReceiptSkill`。
- [ ] `taskPrompt` 仍注入 taskId / projectId / botId / 归档路径。
- [ ] 相关单测 + 构建通过。

## 3. 技术方案摘要

- **skill 文档**：`docs/skill/rock-task-receipt.md`，frontmatter 含 `name/description/category/tags/status`；正文为静态回执指引，路径处写「归档文件绝对路径见任务上下文」。
- **自动绑定**：`agent.service.ts` `createAgent` 中，`role.code !== 'human-exclusive-assistant'` 时按 slug `rock-task-receipt` 查 id（`skillModel.findOne({ slug })`），`$addToSet` 到 `normalizedData.skills`；查不到则跳过。
- **rock-tasks 重构**：删除 `RECEIPT_SKILL_CONTENT`、`registerReceiptSkill` 及 `taskPrompt` 里的 `RECEIPT_SKILL_CONTENT` 拼接，保留动态上下文。

### 影响范围

- **Seagull**：`docs/skill/rock-task-receipt.md`、`app/backend/apps/agents/src/modules/agents/agent.service.ts`。
- **Rock**：`packages/rock/rock-tasks/src/index.ts`。
- **数据库 / API**：无新端点；复用 `agent_skills`、`Agent.skills`、`/skills/docs/sync`、`/skills/assign`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0076_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- skill 未同步时 `findSkillIdBySlug` 返回 null，自动绑定优雅跳过（不阻断建 bot）。
- 本地自定义 bot 无 Seagull `Agent` 记录，回执 skill 注入不在本需求范围。
