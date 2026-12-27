# Development: REQ-0273_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0273_DEVELOPMENT |
| 关联 Requirement | [REQ-0273](../requirement/REQ-0273_PROJECT_LEAD_VERIFY_SKILL.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN](../plan/ROCK_ASSISTANT_TASK_ORCHESTRATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-32f64c89-fabb-4986-86ac-1720320edfc9 |
| 开发日期 | 2026-12-27 |
| 状态 | 已完成 |

## 2. 实现摘要

把完工核验从「专属助理读 events 轨迹」改为「研发项目负责人读文档 + 代码对照 plan」，并推进 requirement/plan 文档状态：development 完成置 requirement `in-review`，验收通过置 `done`、plan 下全 done 时置 plan `in-review`。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/data/seed/skills/rock-task-verify.md` | 重写：去掉 `includeEvents`/tool 轨迹，改为文档+代码核验 + 文档状态流转 |
| `app/data/seed/teams/software-team/roles.json` | `role-rd-project-manager` 的 `skills` / `defaultActiveSkillIds` 增加 `rock-task-verify` |
| `docs/rules/REQUIREMENT.md` | 状态流转说明 + 检查点（dev→in-review，验收→done） |
| `docs/rules/PLAN.md` | 「结束后」步骤：development 完成置 in-review + 验收步骤 |
| `docs/rules/GIT_WORKFLOW.MD` | 收尾流程：dev→in-review + 验收 → done / plan in-review |

### 前端

无。

### 数据库 / Schema

无（seed 重灌后生效）。

## 4. 验证结果

- [x] JSON 校验通过（roles.json）
- [x] 状态流转与 skill 内容人工核对
- [ ] Lint / TypeCheck 通过（纯文档/seed，无 TS）
- 验证说明：无后端代码，无单元测试；靠文档一致性核对。

## 5. 踩坑记录

- `roles.json` 里多个角色共享 `"skills": ["seagull-bot-rd-worker"]`，需用角色专属的 `tools` 尾部 + 文件结尾 `}` 作锚点定位 `role-rd-project-manager`。

## 6. 关联 Fix

无。
