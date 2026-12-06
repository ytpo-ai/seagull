# Development: REQ-0076_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 关联 Requirement | [REQ-0076 任务回执 skill 化 + 自动绑定 agent bot](../requirement/REQ-0076_ROCK_TASK_RECEIPT_SKILL.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TASK_RECEIPT_SKILL_PLAN](../plan/ROCK_TASK_RECEIPT_SKILL_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 开发日期 | 2026-11-17 |
| 状态 | 已完成 |

## 2. 实现摘要

把「任务回执」从 `rock-tasks` 内联常量改为正规 Seagull skill：新增 `docs/skill/rock-task-receipt.md`（静态回执指引），`createAgent` 对非专属助理 agent bot 自动绑定该 skill（按 slug 查 id），并删除 `rock-tasks` 里的内联 `RECEIPT_SKILL_CONTENT` / `registerReceiptSkill` / prompt 注入。

## 3. 代码改动点

### Seagull（`app/backend/apps/agents/`）

| 文件 | 改动说明 |
|------|----------|
| `docs/skill/rock-task-receipt.md` | 新增：静态回执指引（frontmatter + JSON 格式 + 写入方式） |
| `src/modules/agents/agent.service.ts` | `createAgent` 对 `role.code !== 'human-exclusive-assistant'` 的 agent 自动追加回执 skill id（`findSkillIdBySlug('rock-task-receipt')`，未同步则跳过）；新增 `findSkillIdBySlug` helper + 常量 |

### rock（workspace/rock）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-tasks/src/index.ts` | 删除 `RECEIPT_SKILL_CONTENT` 常量、`registerReceiptSkill` 方法及其调用；`taskPrompt` 移除 `RECEIPT_SKILL_CONTENT` 拼接，保留 taskId/projectId/botId/归档路径 |

### 数据库 / API

| 变更 | 说明 |
|------|------|
| 无新端点 | 复用 `agent_skills`、`Agent.skills`、`/skills/docs/sync`、`/skills/assign` |

## 4. 验证结果

- [x] rock-tasks `tsc -b` 通过
- [x] rock-tasks `oxlint`（改动的 `index.ts`）0 错误
- [x] rock-tasks 单测通过（work-records 6/6）
- [x] Seagull agents app `tsc --noEmit` 通过

## 5. 踩坑记录

- `rock-tasks` 里遗留的 `work-records.ts` 有 14 条 oxlint 错误（REQ-0073/74 未 lint 的遗留），与本次改动无关，未一并修。
- skill 未同步时 `findSkillIdBySlug` 返回 null，自动绑定优雅跳过，避免建 bot 因缺 skill 而报错。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |
