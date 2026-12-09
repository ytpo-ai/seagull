# Development: REQ-0216 Skill 编辑体验重构（双模式 + 系统属性分离 + 激活标签独立）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0216 |
| 所属 Plan | PLAN-0293 |
| 所属 Feature | AGENT_SKILL |
| Agent Name | dsh |
| Agent Session | — |
| 创建日期 | 2026-12-10 |

## 2. 实现摘要

1. **数据模型**：`agent_skills` 新增 `activationTags: string[]`，`tags` 收紧为普通标签。
2. **解析收敛**（`skill-doc-loader.service.ts`）：`toLoadedSkillDoc` 不再读顶层 `status`/`projectId`/`builtinForAllBots`/`deployToExecutor`/`perBotIdentity`；从 `metadata` 提取 `deployToExecutor`/`builtinForAllBots`/`perBotIdentity` 并剥离；非标准 frontmatter 顶层字段折叠进 `metadata`；`parseContent` 只返回文档字段 + `sourceHash`/`raw`。
3. **service/controller**：`createSkill`/`updateSkill` 支持 `activationTags`（空则 `$unset`）；`cacheSkillIndex` 增 `activationTags`；`collectChangedFields` 只比对文档字段；`syncSingleSkillDoc` 更新路径只回写文档字段。
4. **运行时**：`shouldActivateSkillContent` tags 模式改读 `skill.activationTags`；`EnabledAgentSkillContext` 增 `activationTags`；`agent-executor` 构建 context 时填充。
5. **迁移**：新增 `scripts/migrate/skill-activation-tags-split.ts`（tags→activationTags 拆分 + metadata flags 回填顶层并剥离，幂等）；`manifest.json` 版本 10 → 11。
6. **seed 迁移**：15 个 seed md 移除顶层 `status`，`deployToExecutor`/`builtinForAllBots`/`perBotIdentity` 下沉到 `metadata`。
7. **前端**：编辑抽屉 + 新增向导重构为左文档（全文/正文双模式）+ 右系统属性；`TagsEditor` 拆为 `PlainTagsEditor` + `ActivationTagsEditor` + `MetadataEditor`；`parseSkillDoc` 返回契约收敛。

## 3. 测试结果

- 后端 jest：`context-strategy.service.spec.ts`、`skill.service.spec.ts`、`skill-doc-loader.service.spec.ts`、`toolset-context.builder.spec.ts`、`agent.service.spec.ts` 通过（新增/改造 activationTags、seed 检测不回写系统属性、parse 剥离系统属性用例）。
- 前端 `tsc --noEmit` 通过、`npm run build` 通过。
- 后端改动文件 eslint 通过；`tsc --noEmit` 仅 `mcp-client.controller.ts` 4 处既有 TS4053（无关）。
- 全量 jest 仍有 `agent-executor.service.spec.ts` 的「tool input repair 断言过时」既有失败（与本次无关）。

## 4. 关键文件

- 后端：`agent-skill.schema.ts`、`skill-doc-loader.service.ts`、`skill.service.ts`、`skill.controller.ts`、`context-strategy.service.ts`、`agent.types.ts`、`agent-executor.service.ts`、`scripts/migrate/skill-activation-tags-split.ts`（新）。
- 数据：`app/data/seed/manifest.json`、`app/data/seed/skills/*.md`（15 个）。
- 前端：`pages/Skills.tsx`、`services/skillService.ts`、`types/index.ts`。
- 文档：`docs/feature/AGENT_SKILL.md`、`docs/api/AGENTS_API.md`。

## 5. 遗留/注意事项

- 迁移脚本需连库执行：`npx ts-node -r tsconfig-paths/register scripts/migrate/skill-activation-tags-split.ts [--dry-run]`。
- `manifest.json` 版本编号 11：主 checkout 另有一笔未提交的 `10→11`（rock-onboarding）改动在不同分支，合流时需协调版本号。
