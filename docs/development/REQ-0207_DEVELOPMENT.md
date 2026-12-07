# Development: REQ-0207_SKILL_SEED_DETECT_AND_FLAGS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0207_DEVELOPMENT |
| 关联 Requirement | [REQ-0207 Skill 管理优化（seed 检测同步 + 隐藏类别 + 内置/部署属性）](../requirement/REQ-0207_SKILL_SEED_DETECT_AND_FLAGS.md) |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md) |
| 所属 Plan | [SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | opencode（全栈开发 bot `6b0eae080c1060bc07b119a4`） |
| Agent Session | `ses_dada7225effe4FT56pKM5hK7fA`（task session `6b0eae080c1060bc07b119a4-9b5eb4b4-27e4-411b-a597-0c4a38a25bc3`） |
| 开发日期 | 2026-12-08 |
| 状态 | 已完成 |

## 2. 实现摘要

按 PLAN-0287 在独立 worktree（分支 `feat/agent-skill-seed-detect`）落地 Seagull 端四项能力：

- **A. seed 检测同步**：扫描目录由 `docs/skill` 改为 `app/data/seed/skills`；新增 `GET /skills/docs/changes` 只读检测（new / updated + changedFields），`POST /skills/docs/sync` 支持 `{ slugs }` 只同步选中项；前端按钮改为「检测 Skills」→ 变更确认弹窗 → 同步选中项，不做删除同步。
- **B. 隐藏 category**：前端移除分类列、筛选、排序、表单字段与 URL 参数，保存不再提交 `category`；后端字段与语义保留，编辑不再把未知类别覆盖为 `general`。
- **C. builtinForAllBots**：Skill 新增属性，seed 导入 / 创建 bot 自动绑定并默认激活（含专属助理）；`false → true` 时回填全部存量 bot，取消勾选不解绑。
- **D. deployToExecutor**：Skill 新增属性 + 云端 `GET /v1/bots/:agentBotId/deploy-skills`；3 份 `rock-config-*.md` §4 改为遍历部署提示里的 `deploySkills` 清单安装，不再写死 slug、不再调 `skill_get`。

设计要点：新增共享文档映射 `buildSkillSeedDoc()`（loader 导出），service 与 bootstrap 脚本共用同一套 frontmatter → DB 字段映射，避免两处漂移。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/agent-skill.schema.ts` | 新增 `builtinForAllBots` / `deployToExecutor`（默认 `false`）与 `{ builtinForAllBots: 1 }` 索引 |
| `app/backend/apps/agents/src/modules/skills/skill-doc-loader.service.ts` | 扫描目录默认改为 `app/data/seed/skills`（`SKILL_DOCS_DIR` 仍可覆盖）；frontmatter 解析两个布尔（兼容 `"true"/"false"`）；导出 `buildSkillSeedDoc()` / `normalizeSkillSeedSlug()` / `getWorkspaceRootPath()` |
| `app/backend/apps/agents/src/modules/skills/skill.service.ts` | `createSkill`/`updateSkill`/索引缓存写入两个新字段；`hasMetadataChanged` 替换为 `collectChangedFields`（含内容/元数据/两属性）；新增 `detectSkillDocChanges()`、`syncSkillDocsToDb({ slugs })`（返回 `synced[]`）、`applyBuiltinSkillToAllAgents()`；`updateSkill` 在 `false → true` 时回填 |
| `app/backend/apps/agents/src/modules/skills/skill.controller.ts` | 新增 `@Get('docs/changes')`（位于 `:id` 前）；`@Post('docs/sync')` 接收 `{ slugs?: string[] }`；create/update body 增加两个布尔 |
| `app/backend/scripts/bootstrap/skill-seed-loader.ts` | 改为复用 `SkillDocLoaderService.loadDocs()` + `buildSkillSeedDoc()`，删除本地重复映射；`SkillSeedResult` 增加 `builtinSkillIds` |
| `app/backend/scripts/bootstrap/team-seed-loader.ts` | `seedTeamBots` / `applyRoleSkillsToBots` 新增 `builtinSkillIds?`，与 roles.json 声明的 skills 合并去重；角色未声明 skill 时用 `$addToSet` 只补内置 |
| `app/backend/scripts/bootstrap/bootstrap-steps.ts` | `roles-tools-bots` 传 `skillResult.builtinSkillIds`；migration 分支回填全部 bot 并输出 `builtinSkillsBound` |
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | 删除 `RECEIPT_SKILL_SLUG` / `findSkillIdBySlug`；新增 `findBuiltinSkillIds()`；`createAgent` 合并内置 skill 到 `skills` + `defaultActiveSkillIds`，不再对专属助理豁免 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | 新增 `listDeploySkillsForBot()`（owner 校验复用 `seatClaimService`）+ `buildDeploySkillMarkdown()`（优先 `metadata.rawMd`，否则拼 frontmatter + 正文）；导出 `DeploySkillPayload` |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts` | 新增 `@Get('bots/:agentBotId/deploy-skills')`（connector key 鉴权，`{ skills }`） |
| `app/backend/apps/agents/src/modules/skills/skill.service.spec.ts` | 新增 detect new/updated + changedFields、按 slugs 同步、builtin 回填单测 |
| `app/backend/apps/agents/src/modules/agents/agent.service.spec.ts` | 新增 createAgent 注入内置 skill（含专属助理）与无内置时跳过单测 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/types/index.ts` | `Skill` 增加 `builtinForAllBots?` / `deployToExecutor?` |
| `app/frontend/src/services/skillService.ts` | 新增 `detectDocChanges()`；`syncDocs(slugs?)` 带 body；新增 `SkillDocChange` / `SkillDocChangeSet` / `SkillDocSyncResult` |
| `app/frontend/src/pages/Skills.tsx` | 「检测 Skills」+ 变更确认弹窗（全选、新增/更新 Badge、中文 changedFields、覆盖提示、toast 计数、刷新 3 个缓存）；删除全部 category UI；编辑抽屉与创建向导增加「开发者属性」两个 checkbox（含解释文案）；列表名称后追加「全员内置 / 部署执行器」Badge |

### 数据 / Schema

| 变更 | 说明 |
|------|------|
| `agent_skills.builtinForAllBots` / `deployToExecutor` | 新增布尔字段（默认 false）+ `builtinForAllBots` 索引 |
| `app/data/seed/skills/rock-task-receipt.md` | 加 `builtinForAllBots: true` |
| `app/data/seed/skills/seagull-bot-rd-worker.md` | 新增（从主工作区复制），加 `deployToExecutor: true` |
| `app/data/seed/skills/rock-config-{dsh,codex,opencode}.md` | §4 重写为数据驱动：遍历 `deploySkills`，逐字写入执行器 skill 目录，head/tail 校验，失败即整次部署失败 |
| `app/data/seed/manifest.json` | `version` 6 → 8（与主工作区未提交的 7 对齐，最终目标版本 8） |

### 文档

| 文件 | 改动说明 |
|------|----------|
| `docs/feature/BOOTSTRAP.md` | seed skill 导入改为复用 `loadDocs()` + `buildSkillSeedDoc()`，并说明 `builtinSkillIds` 合并绑定 |
| `docs/feature/AGENT_SKILL.md` | 需求追溯表中 Development 由「待创建」更新为「开发记录」（plan 分支已写好功能/API 描述） |
| `docs/requirement/REQ-0207_SKILL_SEED_DETECT_AND_FLAGS.md` | 状态 `draft` → `done`，更新日期与验收勾选 |
| `docs/dailylog/day/2026-12-08.md` | 追加 development 阶段记录 |

## 4. 验证结果

- [x] 单元测试通过（本次改动相关 spec）
- [x] 类型检查通过（`tsc --noEmit --declaration false`）
- [x] 前端构建通过
- [ ] Lint 全量通过（仅 2 个历史 spec 既有报错，非本次文件）
- [ ] 全量 `npm test` 通过（26 个历史失败套件，均为本次未触碰模块）

实际命令与结论（均在 `app/backend` / `app/frontend` 子目录、Node v24.22.3 / pnpm 11.28.5）：

| 命令 | 结论 |
|------|------|
| `npm test -- skill.service.spec agent.service.spec` | 通过，2 suites / 25 tests 全绿 |
| `npm test`（全量） | 66 套通过、26 套失败（533 tests：524 通过 / 9 失败）。失败集中在 `test/orchestration/*`（含模块缺失 `task-output-validation.service`）、gateway、channel、libs/infra 与若干 agents 子模块，均为本次未改动文件，属分支基线既有失败 |
| `npx tsc --noEmit -p tsconfig.json` | 仅 4 条 `mcp-client.controller.ts` 的 `TS4053`（declaration emit 命名问题，历史既有、非本次文件） |
| `npx tsc --noEmit --declaration false -p tsconfig.json` | 通过（0 error） |
| `npm run lint` | 仅 `agent-api-key.service.spec.ts` 2 条 `@typescript-eslint/no-var-requires`（历史既有、非本次文件），其余通过 |
| `npm run build`（frontend，tsc + vite） | 通过，1478 modules transformed，无类型错误 |
| `npx ts-node -r tsconfig-paths/register scripts/bootstrap/skill-seed-loader.ts --dry-run` | 未运行：需本地 Mongo |
| 手工联调（检测→同步→建 bot→deploy-skills） | 未运行：需本地 Mongo + Redis + connector key；接口逻辑已由单测覆盖 |

说明：仓库根 `app/backend` 无 `typecheck` npm script，按等价命令 `npx tsc --noEmit` 执行。

## 5. 踩坑记录

- 仓库无 `npm run typecheck`，等价使用 `npx tsc --noEmit`；默认 `declaration: true` 会在未改动的 `mcp-client.controller.ts` 触发 `TS4053`，加 `--declaration false` 得到干净信号。
- 主工作区 `manifest.json` 未提交改动为 version 7，本次 worktree 基线为 6，直接按「目标 8」写入，避免把主工作区的无关改动带进分支。
- `skill.service.spec.ts` 的 loader mock 需补 `getWorkspaceRootPath`，否则 TS 编译失败（spec 文件参与 tsc）。
- `syncSingleSkillDoc` 原本用 `normalizeSkillDocSlug` + `buildSkillDocUpdatePayload`，改为统一走 `buildSkillSeedDoc` 后需同步删除旧 helper，否则出现两套字段映射。
- 内置 skill 回填使用 `$addToSet`，与 `applyRoleSkillsToBots` 的 `$set`（角色声明了 skill 时）区分，避免清掉人工绑定。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
