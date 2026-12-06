# Plan: SKILL_PROVENANCE_SOURCE_RECORDING_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md)（技能管理与绑定） |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 优先级 | medium |
| 创建日期 | 2026-11-21 |

## 2. 背景

`agent_skills` 的来源记录不完整。REQ-0022 引入的 `provenance{source, refRunIds}` 中，`source` 同时承担「来源类型」语义，且枚举仅覆盖 `manual / hr-synthesis` 两种；「本地文档同步（docs/sync）」「本地文件导入」「URL 导入」「prompt 库导入」「手动编辑」等来源或丢失、或只散落在前端 `metadata.importedFrom`（自由 JSON），无结构化一等字段，无法在列表/详情统一展示与追溯。

## 3. 目标

重构 `provenance` 为结构化来源记录：**`type` 记录来源类型，`source` 记录来源值（文件名 / url / template id / 文档路径等）**，并让所有写路径统一落库、前端统一展示。

## 4. 执行步骤

1. [x] schema 重构：`SkillProvenanceSource` → `SkillProvenanceType`（`manual / hr-synthesis / docs-sync / file / url / prompt`），`provenance` 改为 `{ type, source?, refRunIds?, sourceHash? }`（用独立子 schema 规避嵌套字段名 `type` 与 mongoose 保留字冲突）。
2. [x] 后端写路径统一落 `provenance`：`createSkill`（默认 manual / 前端显式传）、`docs/sync`（`{ type: 'docs-sync', source: <文件名> }`）、`synthesizeCandidate`（`type: 'hr-synthesis'`）、`updateSkill`（默认保留，仅显式传时更新）。
3. [x] 前端：`Skill` 类型新增 `provenance`；新建向导改传 `provenance`（file/url/prompt/direct）；列表新增「来源」列 + 详情抽屉展示来源；废弃 `metadata.importedFrom`。
4. [x] 测试：更新 lifecycle/service 单测断言（source→type、docs-sync provenance、createSkill 默认）。
5. [x] 文档：本 plan + 追加到 REQ-0022 requirement/development。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0094 | Skill 字段收敛（provenance 来源记录重构） | [追加说明](../requirement/REQ-0094_SKILL_FIELD_CONVERGENCE.md) | done |

> 本计划为 REQ-0094（字段收敛）的落地项，未新开 requirement，直接追加到已有 requirement/development 文档。

## 6. 关键影响点

- **后端**：`schemas/agent-skill.schema.ts` + `modules/skills/skill.service.ts` / `skill-synthesis.service.ts` / `skill.controller.ts`。
- **前端**：`types/index.ts` + `pages/Skills.tsx`。
- **数据库**：`agent_skills.provenance` 结构变更（**未做存量迁移**，旧结构保持不变）。
- **API**：`POST /skills` 增加 `provenance` 字段透传（向后兼容，可选）。
- **文档**：本 plan + REQ-0022 requirement/development 追加。

## 7. 风险与依赖

- 未做数据迁移：存量数据仍是旧 `provenance{source, ...}` 结构，前端对旧数据展示「来源」为 `—`（`formatProvenance` 兜底）。
- 嵌套字段名 `type` 为 mongoose 保留字，需独立子 schema 定义（已处理）。
- 无其它运行时消费方读取 `provenance.source`（已排查），改造风险低。

## 8. 备注

- 本计划挂靠 REQ-0094（字段收敛）：provenance 由 `{source, refRunIds}` 收敛为 `{type, source, refRunIds, sourceHash}`；与 REQ-0093（parse 端点返回 `sourceHash`）同属 skill 字段治理链路，`sourceHash` 由「仅解析返回」提升为 `provenance.sourceHash` 一等字段。
