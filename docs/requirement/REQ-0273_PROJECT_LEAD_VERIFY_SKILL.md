# Requirement: REQ-0273_PROJECT_LEAD_VERIFY_SKILL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0273 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-32f64c89-fabb-4986-86ac-1720320edfc9 |
| 状态 | in-review |
| 创建日期 | 2026-12-27 |
| 最后更新 | 2026-12-27 |

## 2. 需求描述

### 2.1 背景

完工核验（REQ-0261 / REQ-0270）原由专属助理读 `task.show { includeEvents: true }` 的 tool.call/tool.result 轨迹判定，上下文重、且核验依据是工具轨迹而非交付物本身。改为由「研发项目负责人」bot 对照 plan 核验开发内容（文档 + 代码），并推进 requirement/plan 文档状态。

### 2.2 目标

- 重写 `rock-task-verify` skill：不再读 events，改为读文档 + 代码对照 plan 核验。
- 把验收 skill 绑定到 `研发项目负责人` 角色。
- 文档状态流转：development 完成置 requirement `in-review`；验收通过置 `done`、plan 下全 done 时置 plan `in-review`。

### 2.3 验收条件

- [ ] `rock-task-verify` skill 内容不再出现 `includeEvents` / tool.call / tool.result 轨迹读取。
- [ ] `role-rd-project-manager` 的 `skills` 与 `defaultActiveSkillIds` 含 `rock-task-verify`。
- [ ] `docs/rules/REQUIREMENT.md`、`PLAN.md`、`GIT_WORKFLOW.MD` 状态流转与上文一致。

## 3. 技术方案摘要

纯文档 / seed 改动，无后端 schema 变更。涉及：

- `app/data/seed/skills/rock-task-verify.md`（重写）
- `app/data/seed/teams/software-team/roles.json`（rd-project-manager 挂 skill）
- `docs/rules/REQUIREMENT.md` / `PLAN.md` / `GIT_WORKFLOW.MD`（状态流转）

### 影响范围

- **后端**：无
- **前端**：无
- **数据库**：无（seed 重灌后生效）
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0273_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 与 REQ-0274（Rock 编排）配套；本需求只管 Seagull 侧。
