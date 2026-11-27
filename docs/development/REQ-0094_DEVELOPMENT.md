# Development: REQ-0094_SKILL_FIELD_CONVERGENCE（provenance 来源记录重构）

> 关联 Plan：`docs/plan/SKILL_PROVENANCE_SOURCE_RECORDING_PLAN.md` · Requirement：`docs/requirement/REQ-0094_SKILL_FIELD_CONVERGENCE.md`

## 1. 结论

将 skill 来源记录收敛为结构化 `provenance` 字段（`type` = 来源类型、`source` = 来源值），统一各写路径落库 + 前端展示。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 字段结构 | `provenance{type, source, refRunIds, sourceHash}`；`type` 枚举 `manual / hr-synthesis / docs-sync / file / url / prompt` |
| 字段名冲突 | 嵌套字段名 `type` 为 mongoose 保留字，用独立子 schema `SkillProvenanceSchema`（`_id: false`）定义 |
| 来源值 | `docs-sync`=文件名、`file`=文件名、`url`=url、`prompt`=模板 id、`manual`/`hr-synthesis`=空 |
| 更新语义 | `updateSkill` 默认保留原 provenance，仅显式传入时更新 |
| 迁移 | 不做存量数据迁移（旧结构保持不变） |

## 3. 实现改动

- `schemas/agent-skill.schema.ts`：`SkillProvenanceSource` → `SkillProvenanceType` + 新增 `SkillProvenance` 接口 + `SkillProvenanceSchema`。
- `modules/skills/skill.service.ts`：`createSkill` 写 `provenance`（默认 `manual`）+ 新增 `normalizeProvenance` 归一化；`buildSkillDocUpdatePayload` 写 `{ type: 'docs-sync', source: basename(filePath) }`；`updateSkill` 仅显式传入时更新。
- `modules/skills/skill-synthesis.service.ts`：`source: 'hr-synthesis'` → `type: 'hr-synthesis'`。
- `modules/skills/skill.controller.ts`：`createSkill` body 透传 `provenance`。
- 前端 `types/index.ts` 增 `provenance`；`pages/Skills.tsx` 新建向导改传 `provenance`（file/url/prompt/direct），列表新增「来源」列 + 详情抽屉展示来源，废弃 `metadata.importedFrom`。

## 4. 验证结果

- `skills` 单测 13 passed（source→type、docs-sync provenance、createSkill 默认）。
- 后端 `tsc --noEmit` 0 error；前端 `tsc --noEmit` 0 error。

## 5. 遗留 / 待确认

- REQ-0094 其余字段收敛目标（死字段下线、slug 唯一索引调整、projectId）尚未落地，本记录仅覆盖 provenance 部分。
- 存量数据未迁移：旧 `provenance{source}` 结构数据前端展示来源为 `—`。
