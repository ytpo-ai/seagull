# Requirement: REQ-0097

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0097 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md)（Agent 技能绑定） |
| 所属 Plan | [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 优先级 | P1 |
| 创建日期 | 2026-11-19 |

## 2. 需求描述

### 2.1 背景

后端已有 Skill 生命周期状态机（`skill-lifecycle.service.ts`）：`candidate →(promote/reject)→ active/deprecated`、`active →(deprecate)→ deprecated`、`experimental/disabled →(migrate)→ candidate/deprecated`。但前端缺少审核/弃用 UI，后端 lifecycle controller 未鉴权，审核历史无记录。

### 2.2 目标

1. 详情抽屉「详情」Tab 顶部新增「生命周期区」：按状态 + 权限渲染「审核通过 / 驳回 / 弃用 / 迁移」动作。
2. 权限 gate（分人类 / agent bot）：
   - 人类员工：均可执行审核（promote/reject）与弃用（deprecate）。
   - agent bot：仅「HR 总监」角色可经 skill 工具（MCP）审核；其他 agent bot 不可。当前 skill 工具仅有 list/create，**暂不创建审核工具**。
3. 审计记录：审核/弃用动作写入系统操作日志（`OperationLog`），不单独建 skill audit 字段/时间线。

## 3. 验收条件

- [ ] `candidate` 显示「审核通过/驳回」；`active` 显示「弃用」；`experimental` 显示「迁移为候选」；`deprecated/disabled` 无动作
- [ ] 人类员工可操作审核/弃用；agent bot 仅 HR 总监可经工具审核（前端 gate + 后端守卫）
- [ ] 审核/弃用动作写入 `OperationLog`（agent bot 经工具时正确落 `assistantAgentId` + `humanEmployeeId` 兜底）
- [ ] 破坏性动作（驳回/弃用）二次确认；提交 pending 禁用 + 失败可见错误

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/frontend/src/pages/Skills.tsx` | 详情抽屉「生命周期区」动作按钮（状态 + 身份 gate） |
| `app/frontend/src/services/skillService.ts` | 复用已有 `reviewSkill`/`deprecateSkill`（新增 `migrateStatuses` 如需） |
| `app/backend/apps/agents/src/modules/skills/skill-lifecycle.controller.ts` | 补鉴权守卫（人类放行，agent bot 校验 HR 总监角色） |
| `app/backend/apps/agents/src/modules/skills/skill-lifecycle.service.ts` | 审核/弃用动作写 `OperationLog` |

## 5. Fix 记录

（暂无）
