# Requirement: REQ-0207_SKILL_SEED_DETECT_AND_FLAGS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0207 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md) |
| 所属 Plan | [SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-d86b0cd8-143b-428f-9aa3-67b925c29200 |
| 状态 | done |
| 创建日期 | 2026-12-08 |
| 最后更新 | 2026-12-08 |

## 2. 需求描述

### 2.1 背景

1. seed skill（`app/data/seed/skills/*.md`）只在 bootstrap 时导入 DB，之后变更无法进系统；前端「同步文档」按钮的扫描目录是 `docs/skill`（错的），会把文档类 skill 塞进库。
2. `category` 只用于列表筛选/排序/搜索与 memo 文本，无注入/激活/绑定语义，且无类别规范；前端 `normalizeCategory()` 会把未知类别静默改成 `general`，编辑 skill 时造成数据损坏。
3. 「全员 bot 内置」写死在 `AgentService.createAgent`（slug `rock-task-receipt`）；「部署到执行 Agent」写死在 3 份 `rock-config-*.md`（靠专属助理的 `skill_get`）。两者都无法按 skill 属性配置。

### 2.2 目标

1. 「同步文档」改为「检测 Skills」：以 `app/data/seed/skills` 为源检测新增/变更，弹窗列出变更 skill 文件，确认后只同步选中项。
2. 前端隐藏 `category`（表单 / 列表列 / 筛选 / 排序），后端字段与 memo 文本不动。
3. Skill 新增 `builtinForAllBots`（全员 bot 默认内置）：seed 导入与界面创建 bot 均自动绑定 + 默认激活；勾选当刻回填存量 bot；取消勾选不自动解绑。
4. Skill 新增 `deployToExecutor`（部署到执行 Agent）：云端暴露 bot 级部署清单端点，供 Rock 部署时安装到执行器。
5. 表单中两个属性均带解释文案。

### 2.3 验收条件

- [x] `GET /api/skills/docs/changes` 返回 `{ scanned, unchanged, changes: [{ slug, name, fileName, filePath, changeType, changedFields }] }`；无改动时 `changes` 为空数组；新增文件为 `new`，正文/元数据/新属性变化为 `updated` 且 `changedFields` 含对应字段。
- [x] `POST /api/skills/docs/sync` 支持 `{ slugs?: string[] }`：传 slugs 时只同步这些 slug，不传时全量；返回 `{ scanned, inserted, updated, skipped, failed, synced }`。
- [x] 扫描目录默认是 `app/data/seed/skills`（`SKILL_DOCS_DIR` 仍可覆盖）；不再默认扫描 `docs/skill`。
- [x] Skills 页右上角按钮为「检测 Skills」：无变更提示「已是最新」；有变更弹窗列出文件（默认全选、显示新增/更新与变更字段），确认后 toast 计数并刷新列表。
- [x] Skills 页不再出现「分类」字样（表单、列表列、筛选、排序均无）；编辑并保存一个 `category=rock` 的 skill 后，DB 中 `category` 仍为 `rock`。
- [x] 创建/编辑表单出现「全员 bot 默认内置」「部署到执行 Agent」两个复选框，且各带解释文案（文案见 plan §5.1）。
- [x] 勾选「全员 bot 默认内置」并保存后：`agent_skills.builtinForAllBots = true`，且所有存量 `agent_bots` 的 `skills` / `defaultActiveSkillIds` 都含该 skill id。
- [x] `POST /agents` 创建 bot 时自动带上所有 `builtinForAllBots=true`（且 `status != disabled`）的 skill，含专属助理角色。
- [x] seed 导入的 bot（`seedTeamBots`）同样带上内置 skill；migration 回填后存量 bot 一致。
- [x] `app/data/seed/skills/rock-task-receipt.md` 带 `builtinForAllBots: true`，`seagull-bot-rd-worker.md` 带 `deployToExecutor: true`；manifest 版本为 8。
- [x] `GET /v1/bots/:agentBotId/deploy-skills`（connector key）返回该 bot 绑定且 `deployToExecutor=true` 的 skill 列表，每项含 `slug/name/description/markdown`，`markdown` 带 frontmatter；非属主 403，未声明属性的 skill 不返回。
- [x] 3 份 `rock-config-{dsh,codex,opencode}.md` 的 §4 不再写死 `seagull-bot-rd-worker`、不再调用 `skill_get`，改为遍历部署清单 `deploySkills` 安装。
- [x] 后端 `npm run test -- skill.service`、`agent.service` 通过；`npm run lint` / `npm run typecheck` 通过；前端 `npm run build` 通过。

## 3. 技术方案摘要

详见 [Plan §5.1](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md#51-req-0207seagull-端)。要点：

- 新增共享文档映射 `buildSkillSeedDoc()`（loader 导出），service 与 bootstrap 脚本共用，避免两套映射漂移。
- 检测与同步复用现有 `syncSingleSkillDoc`，字段比对抽成 `collectChangedFields()`，并纳入两个新属性。
- 内置 skill 绑定三处：`createAgent`（查询属性）、`seedTeamBots`/`applyRoleSkillsToBots`（seed）、`updateSkill` 勾选时回填（存量）。
- 部署清单端点在 `LLMProxyService` 内实现（复用 `seatClaimService` 的 owner 校验），markdown 优先取 `metadata.rawMd`。

### 影响范围

- **后端**：skill schema / service / controller、bootstrap 三个加载器、`AgentService.createAgent`、LLM Proxy 新增 bot 级端点。
- **前端**：`Skills.tsx`、`skillService.ts`、`types/index.ts`。
- **数据库**：`agent_skills` 新增 `builtinForAllBots` / `deployToExecutor`（含索引）；存量 bot 回填内置 skill；manifest 版本 7→8。
- **API**：`GET /skills/docs/changes`、`POST /skills/docs/sync`（body 扩展）、`GET /v1/bots/:agentBotId/deploy-skills`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0207_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 验证补充：本次改动相关 spec（skill.service / agent.service）与前端 build、`tsc --noEmit` 均通过；全量 `npm test` 与 `npm run lint` 命中 26 个历史失败套件 / 2 条历史 lint 报错，均在本次未改动文件（orchestration、gateway、channel、libs/infra、agent-api-key spec 等），详见开发记录 §4。

- 不做「seed 文件删除 → 删库」同步。
- 取消勾选「全员 bot 默认内置」不自动解绑（无法区分自动绑定与人工绑定），解释文案已写明。
- 主工作区存在未提交改动（含未跟踪的 `seagull-bot-rd-worker.md` 与 `rock-config-*.md` 的硬编码 §4），开发必须在独立 worktree 进行，不得覆盖主工作区改动；旧 §4 方案由本需求取代，废弃与否需与用户确认。
