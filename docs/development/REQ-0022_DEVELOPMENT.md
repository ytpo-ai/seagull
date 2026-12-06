# Development: REQ-0022_SKILL_LIFECYCLE（Skill 生命周期重建）

> 关联 Plan：`docs/plan/SEAGULL_CP_M4_QUEUE_EVALUATION_PLAN.md` · Requirement：`docs/requirement/REQ-0022_SKILL_LIFECYCLE.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0022_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

落地 Skill 生命周期（D-025）：`candidate → 审核 → active → deprecated` + HR 周期提炼。

- `agent_skills.status` 新增 `candidate`（保留旧 `experimental/disabled` 待迁移），新增 `provenance{source,refRunIds}`。
- `SkillLifecycleService`：`promote`（candidate→active）/`reject`（candidate→deprecated）/`deprecate`（active→deprecated）+ `migrateLegacyStatuses`（experimental→candidate、disabled→deprecated）。
- `SkillSynthesisService`：HR 从成功轨迹提炼 candidate（`source=hr-synthesis` + `refRunIds` 可溯源）。
- 端点 `/skills/:id/review`、`/skills/:id/deprecate`、`/skills/synthesize`、`/skills/migrate-statuses`。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 状态迁移 | 一次性脚本 `migrateLegacyStatuses`；`experimental/disabled` 保留枚举向后兼容读，不物理删字段 |
| 驳回语义 | `reject` → `deprecated`（保留记录不参与新绑定推荐），不物理删除 |
| 溯源 | `provenance.source=hr-synthesis|manual` + `refRunIds`，预留「可打包/可分发」 |
| 提炼聚类 | `synthesizeCandidate` 落库入口，轨迹聚类由 HR 分析侧完成后再调用 |

## 3. 实现改动

- `schemas/agent-skill.schema.ts`：状态枚举 + `provenance` 字段。
- `modules/skills/skill-lifecycle.service.ts` + `skill-synthesis.service.ts` + `skill-lifecycle.controller.ts`。
- `modules/skills/skill-doc-loader.service.ts`：`normalizeStatus` 接受 `candidate`。
- `skill.module.ts`：注册 lifecycle/synthesis service + controller。
- 前端：`services/skillService.ts` 新增 `reviewSkill/deprecateSkill/synthesizeSkill`。

## 4. 验证结果

- `skill-lifecycle.service.spec.ts` 4 用例通过：promote 非 candidate 报 NotFound / migrateLegacyStatuses 计数 / synthesizeCandidate 生成 candidate + provenance / 缺字段 BadRequest。
- `build:agents` + 前端编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- **前端生命周期 UI**：Skills.tsx 未加「审核/废弃/提炼」操作入口（仅 service 层就绪），需在 Skill 详情抽屉补充。
- **轨迹聚类算法**：未实现（HR 分析侧），本需求只落地提炼入库入口。
- **skill 权重（第③反馈路）**：按 D-024 待本需求落地后连，尚未实现。
