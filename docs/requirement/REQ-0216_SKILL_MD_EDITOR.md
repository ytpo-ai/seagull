# Requirement: REQ-0216_SKILL_MD_EDITOR

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0216 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md) |
| 所属 Plan | [SKILL_MD_EDITOR_PLAN](../plan/SKILL_MD_EDITOR_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-12-10 |
| 最后更新 | 2026-12-10 |

## 2. 需求描述

### 2.1 背景

Skill 编辑抽屉目前只有一个「完整 md」裸 `textarea` + 右侧零散表单，正文与 frontmatter 未真正分离；系统内部属性（`status`/`projectId`/`builtinForAllBots`/`deployToExecutor`）与激活标签（`{level}:{label}:{rule}`）混在 frontmatter / `tags` 里，文档与系统逻辑边界不清。

### 2.2 目标

1. 编辑抽屉「编辑」Tab 与「新增 Skill」向导第二步统一为**左右两区**：左区放「全文编辑」或「正文编辑 + 格式化信息」，右区放系统属性。
2. **两种模式**：全文编辑（frontmatter + 正文一个 md 编辑器，frontmatter 可自由加字段）；正文编辑（正文 md + 格式化信息结构化表单 name/description/普通标签/metadata）。
3. **彻底分离**：md frontmatter 只保留 `name`/`description`/`tags`(普通标签)/`metadata`（+ 自由字段折叠进 metadata）；系统属性只进 DB、右区编辑。
4. **激活标签独立**：新增 `activationTags` 字段，运行时激活匹配改读 `activationTags`。
5. **seed 系统属性默认值**：`deployToExecutor`/`builtinForAllBots` 以 `metadata` 承载，seed 首次 insert 时提取为 DB 初始值；后续 sync 不回写。

### 2.3 验收条件

- [ ] 编辑抽屉 + 新建向导均提供「全文 / 正文」两种模式，左文档右属性，交互符合预期。
- [ ] 保存后 `tags` 只含普通标签，`activationTags` 独立持久化；项目/状态/内置/部署只走右区、不进 frontmatter。
- [ ] 运行时激活匹配按 `activationTags` 生效（迁移前后行为一致，有单测覆盖）。
- [ ] 「检测 Skills」只提示 name/description/tags/metadata/content 变更，不再因系统属性差异误报。
- [ ] 迁移后存量 skill 激活标签独立、flags 值不丢；fresh bootstrap 后 rd-worker 仍 `deployToExecutor=true`。

## 3. 技术方案摘要

- 数据模型：`agent_skills` 新增 `activationTags: string[]`，`tags` 收紧为普通标签；系统属性字段保持现有 `projectId`/`status`/`builtinForAllBots`/`deployToExecutor`。
- 解析收敛：`toLoadedSkillDoc` 不再读顶层系统属性；`metadata.deployToExecutor`/`metadata.builtinForAllBots` 提取为 seed 默认值并剥离；非标准 frontmatter 顶层字段折叠进 `metadata`。
- seed 检测/同步收敛：`collectChangedFields` 只比对文档字段；`syncSingleSkillDoc` 更新路径只写文档字段。
- 运行时：`context-strategy.service` tags 模式改读 `skill.activationTags`；`EnabledAgentSkillContext` 增字段。
- 一次性迁移：`scripts/migrate/skill-activation-tags-split.ts`（tags→activationTags 拆分 + metadata flags 落 DB 并剥离）。
- 详细逐文件改动见 [SKILL_MD_EDITOR_PLAN §5](../plan/SKILL_MD_EDITOR_PLAN.md)。

### 影响范围

- **后端**：`skill-doc-loader.service.ts`、`skill.service.ts`、`context-strategy.service.ts`、`agent-executor.service.ts`、`agent.types.ts`、`skill.controller.ts`
- **前端**：`Skills.tsx`、`skillService.ts`、`types/index.ts`
- **数据库**：`agent_skills` 新增 `activationTags` 字段 + 一次性迁移
- **API**：`/skills/parse`、`/skills` create/update 契约

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0216_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 本次仅覆盖 Skill；任务（task）等其它 Markdown 编辑后续复用同思路对齐。
- category 不在本次范围（保持现状，前端已隐藏）。
