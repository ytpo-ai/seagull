# Plan: SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0287 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md)（REQ-0208 关联 [CONNECTOR](../feature/CONNECTOR.md)） |
| 所属项目 | Seagull + Rock（Rock 为 `workspace/rock` 独立仓库） |
| Agent Name | dsh |
| Agent Session | session-d86b0cd8-143b-428f-9aa3-67b925c29200 |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-12-08 |

## 2. 背景

Skill 管理当前有 4 个问题（2026-12-08 与产品负责人确认）：

1. **seed 变更无法进系统**：`app/data/seed/skills/*.md` 只在 bootstrap（首次安装 / manifest 版本升级）时导入 DB。改完 seed skill 后，系统里还是旧内容。前端现有的「同步文档」按钮调 `POST /skills/docs/sync`，扫描的却是 `docs/skill/*.md`（`SkillDocLoaderService.resolveSkillDocsDir()` 默认值），**数据源错了**——点它会把 `docs/skill` 下的文档类 skill 塞进库，而不是更新 seed skill。
2. **类别字段无用且会损坏数据**：`category` 只参与列表筛选/排序/搜索与 memo 文本拼装，不影响注入、激活、绑定、部署；且没有类别规范（库内为 `assistant/config/runner/general/rock/rd-worker/...` 自由值），前端只有 `meeting/plan/discussion/general` 四选项，`normalizeCategory()` 会把未知值静默改成 `general`——每次在前端编辑 `rock-task-receipt` 这类 skill 都会把 category 覆盖为 `general`。
3. **「全员内置」写死在代码里**：`AgentService.createAgent` 硬编码 slug `rock-task-receipt`，对非专属助理 bot 自动绑定；其它 skill 想全员内置只能改代码。seed 导入的 bot 则依赖 `roles.json` 逐个声明，无法做到「全员」。
4. **「部署到执行 Agent」写死在 deploy skill 文档里**：`rock-config-{dsh,codex,opencode}.md` 的 §4 需保证 `seagull-bot-rd-worker` 装到执行器 skill 目录，且靠**专属助理自己的 `skill_get`** 取正文（因为助理身上绑了该 skill）。目标 bot 身上有哪些 skill 完全不参与，无法按 skill 属性驱动。

## 3. 目标

1. 前端「同步文档」→「检测 Skills」：以 `app/data/seed/skills` 为数据源，探测新增/变更，弹窗列出变更文件，确认后只同步选中项。
2. 前端隐藏 `category`（表单 / 列表列 / 筛选 / 排序），后端字段与 memo 文本不动，消除前端覆盖 category 的隐患。
3. Skill 新增属性 `builtinForAllBots`（全员 bot 默认内置）：seed 导入与界面创建 bot 均自动绑定 + 默认激活；勾选后立即回填存量 bot；取消勾选不自动解绑。
4. Skill 新增属性 `deployToExecutor`（部署到执行 Agent）：云端按 bot 暴露「需部署 skill」清单（含完整 markdown），Rock 部署 bot 时拉取并写入执行器 skill 目录（dsh / codex / opencode）。
5. 两个属性在创建/编辑表单里都带解释文案，编辑者能直接看懂。

## 4. 执行步骤

1. [ ] **数据模型 + 解析**：`agent-skill.schema.ts` 增 `builtinForAllBots` / `deployToExecutor`；`skill-doc-loader.service.ts` 的扫描根切到 `app/data/seed/skills`，解析 frontmatter 布尔，抽出 `buildSkillSeedDoc()` 供 service 与 bootstrap 共用。
2. [ ] **检测 + 按需同步**（后端）：`SkillService.detectSkillDocChanges()` / `syncSkillDocsToDb({ slugs })`；`collectChangedFields()` 统一字段比对；`SkillController` 新增 `GET /skills/docs/changes`、`POST /skills/docs/sync` 支持 `slugs`。
3. [ ] **全员内置**（后端 + seed）：`createAgent` 用 `builtinForAllBots=true` 查询替代硬编码 slug；`team-seed-loader` 合并内置 skill 到每个 bot；`bootstrap-steps` 在 migration 时回填存量 bot；`updateSkill` 勾选时即时回填；`rock-task-receipt.md` 标记 true；manifest `7 → 8`。
4. [ ] **部署到执行 Agent**（云端）：`LLMProxyService.listDeploySkillsForBot()` + `GET /v1/bots/:agentBotId/deploy-skills`（返回含 frontmatter 的完整 markdown）；`seagull-bot-rd-worker.md` 标记 true；3 份 `rock-config-*.md` §4 从「写死 slug + skill_get」改为「遍历部署清单 `deploySkills` 逐个安装」。
5. [ ] **前端**：`Skills.tsx` 换按钮 + 变更确认弹窗；隐藏 category；创建/编辑表单新增两个复选框 + 解释文案；列表名称列加两个小徽标。
6. [ ] **Rock 端**：`rock-bot-manager` 部署前拉 `deploy-skills`，把清单写进 `deployPrompt`，拉取失败即部署失败并给诊断；部署记录增加 `deployedSkills`。
7. [ ] **测试与文档**：后端 jest（检测/按需同步/内置绑定/deploy-skills 端点）、Rock 单测（拉取 + 拼 prompt）、手工联调（UI 检测→同步→建 bot→部署）；更新 `docs/feature/AGENT_SKILL.md`、`docs/feature/CONNECTOR.md`、`docs/api/AGENTS_API.md` 与本 plan/requirement 状态。

## 5. 文件级实施指导

### 5.1 REQ-0207（Seagull 端）

| 文件（新增/修改） | 改动要点 | 关键数据结构 / 接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/agent-skill.schema.ts` | 新增两个布尔字段；加 `{ builtinForAllBots: 1 }` 索引（创建 bot 时高频查询） | `@Prop({ default: false }) builtinForAllBots?: boolean;`<br>`@Prop({ default: false }) deployToExecutor?: boolean;` | schema 编译通过；新建 skill 默认 false |
| `app/backend/apps/agents/src/modules/skills/skill-doc-loader.service.ts` | ①`resolveSkillDocsDir()` 默认改 `app/data/seed/skills`（优先级：`SKILL_DOCS_DIR` → `<repo>/app/data/seed/skills` → `<cwd>/app/data/seed/skills` → `<repo>/data/seed/skills`）；②`toLoadedSkillDoc()` 解析 `builtinForAllBots` / `deployToExecutor`（支持 `true`/`false` 字符串与布尔）；③新增导出 `buildSkillSeedDoc(doc: LoadedSkillDoc): Record<string, unknown>`（等价于现有 `SkillService.buildSkillDocUpdatePayload` 的字段集合，含两个新字段，统一 `now` 时间戳） | `LoadedSkillDoc` 增 `builtinForAllBots?: boolean; deployToExecutor?: boolean;`<br>`buildSkillSeedDoc(doc)` → DB 文档（slug/name/description/category/tags/projectId/status/metadata/metadataUpdatedAt/content/contentType/contentHash/contentSize/contentUpdatedAt/updatedAt/builtinForAllBots/deployToExecutor） | 默认目录指向 seed；frontmatter `deployToExecutor: true` 能解析为布尔 `true` |
| `app/backend/apps/agents/src/modules/skills/skill.service.ts` | ①`createSkill`/`updateSkill` 接收两个新字段并落库；`cacheSkillIndex` payload 增加两字段；②把 `hasMetadataChanged()` 改为 `collectChangedFields(existed, next): string[]`（新增 `builtinForAllBots` / `deployToExecutor` 两个 key），`syncSingleSkillDoc` 用它判重；③新增 `detectSkillDocChanges()`：`loadDocs()` → 按 slug 批量查库 → 只返回 new / updated + `changedFields`；④`syncSkillDocsToDb(options?: { slugs?: string[] })` 只同步指定 slug，返回 `synced: string[]`；⑤`applyBuiltinSkillToAllAgents(skillId)`：`agentModel.updateMany({}, { $addToSet: { skills: id, defaultActiveSkillIds: id } })`，在「创建/更新时 `builtinForAllBots` 由 false→true」以及「同步插入/更新且结果为 true」时调用（幂等） | `SkillDocChange { slug; name; fileName; filePath; changeType: 'new' \| 'updated'; changedFields: string[] }`<br>`SkillDocChangeSet { scanned; unchanged; changes: SkillDocChange[] }`<br>`SkillDocSyncResult` 增 `synced: string[]` | 无改动时 `changes: []`；改动正文后 `changedFields` 含 `content`；按 slugs 同步只动选中项；勾选内置后存量 bot 立刻拿到该 skill |
| `app/backend/apps/agents/src/modules/skills/skill.controller.ts` | 新增 `@Get('docs/changes')`；`@Post('docs/sync')` 改收 `@Body() body: { slugs?: string[] }` | `GET /skills/docs/changes` → `SkillDocChangeSet`<br>`POST /skills/docs/sync { slugs?: string[] }` → `SkillDocSyncResult` | 路由顺序不得被 `@Get(':id')` 截获（`docs/changes` 必须在 `:id` 之前声明） |
| `app/backend/scripts/bootstrap/skill-seed-loader.ts` | 改为 `new SkillDocLoaderService().loadDocs()` + `buildSkillSeedDoc()`，删除本地重复的字段映射；写两个新字段；返回值增加 `builtinSkillIds: string[]`（来自解析结果中 `builtinForAllBots === true` 的行） | `SkillSeedResult` 增 `builtinSkillIds` | 脚本 `--dry-run` 正常；与 UI 同步产出的文档字段一致 |
| `app/backend/scripts/bootstrap/team-seed-loader.ts` | `seedTeamBots(..., { builtinSkillIds })` 把内置 skill id 合并进每个 bot 的 `skills` / `defaultActiveSkillIds`（`normalizeStrings` 去重）；`applyRoleSkillsToBots(..., builtinSkillIds)` 同样合并 | 新增可选参数 `builtinSkillIds?: string[]` | seed bot 全部带上内置 skill |
| `app/backend/scripts/bootstrap/bootstrap-steps.ts` | ①`stepRolesToolsBotsInit`：把 `skillResult.builtinSkillIds` 传给 `seedTeamBots`；②`stepOnboardingDataInit`（migration 分支）：`applyRoleSkillsToBots` 传内置 id，并对所有 bot 做一次 `$addToSet` 回填内置 skill（与现有 tools `updateMany` 同位置） | — | 重跑 bootstrap 幂等；存量 bot 被回填 |
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | 删除 `RECEIPT_SKILL_SLUG` 常量与 `findSkillIdBySlug()`，改为 `findBuiltinSkillIds()`（`{ builtinForAllBots: true, status: { $ne: 'disabled' } }`）；`createAgent` 把命中 id 全部加入 `skills` + `defaultActiveSkillIds`（含专属助理，**不再豁免** `ASSISTANT_ROLE_CODE`）；保留 `ensureSkillsExist` 校验 | `private async findBuiltinSkillIds(): Promise<string[]>` | 新建 bot 自动带 `rock-task-receipt` 等内置 skill；未 seed 时优雅跳过 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | 新增 `listDeploySkillsForBot(employeeId, agentBotId)`：owner 校验复用 `seatClaimService.listEmployeeBotIds`；查该 bot 绑定且 `deployToExecutor: true`、`status != disabled` 的 skill；生成 `markdown`（优先 `metadata.rawMd`；否则用 `---\nname/description/category/tags\n---` + 正文拼装） | `{ slug; name; description; contentHash?; markdown }[]` | 非属主 403；未声明部署属性的 skill 不返回；markdown 含 frontmatter |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts` | 新增 `@Get('bots/:agentBotId/deploy-skills')`，鉴权同 `skillForBot` | `GET /v1/bots/:agentBotId/deploy-skills` → `{ skills: DeploySkill[] }` | connector key 鉴权生效；错误码沿用 `resolveErrorStatus` |
| `app/data/seed/skills/rock-task-receipt.md` | frontmatter 增 `builtinForAllBots: true`（该 skill 为全员内置） | — | 检测同步后 DB 中该 skill 两字段为 true/false |
| `app/data/seed/skills/seagull-bot-rd-worker.md` | frontmatter 增 `deployToExecutor: true`（`builtinForAllBots` 保持未声明/false） | — | 该 skill 出现在 `/v1/bots/:id/deploy-skills` 中 |
| `app/data/seed/manifest.json` | `version: 7 → 8`（触发既有实例 migration 重跑 seed + 回填内置 skill） | — | 启动后 `system_bootstrap.seedManifestVersion = 8` |
| `app/data/seed/skills/rock-config-dsh.md`<br>`rock-config-codex.md`<br>`rock-config-opencode.md` | 重写 §4：删除写死的 slug 与 `skill_get` 调用；改为「读取部署清单 `deploySkills`（Rock 注入在部署任务提示里），逐个安装到本工具 skill 根目录」，保留各自根目录（dsh `$HOME/.dsh/skills`、codex `$HOME/.codex/skills`、opencode 项目 `.opencode/skills`（无项目上下文回退 `$HOME/.config/opencode/skills`））、目录/扁平文件就地更新、内容一致跳过、写入后 head/tail 校验；清单为空则跳过 §4；任一安装失败 → 整次部署失败回报。**markdown 已含 frontmatter，直接逐字写入，不要二次加工** | — | 三份文档结构一致，无写死 slug |
| `app/frontend/src/types/index.ts` | `Skill` 增 `builtinForAllBots?: boolean; deployToExecutor?: boolean;` | — | 类型检查通过 |
| `app/frontend/src/services/skillService.ts` | 新增 `detectDocChanges()`；`syncDocs(slugs?: string[])` 改带 body | `GET /skills/docs/changes`<br>`POST /skills/docs/sync` | 调用路径与后端一致 |
| `app/frontend/src/pages/Skills.tsx` | ①「同步文档」按钮 → 「检测 Skills」：点击先检测，无变更 toast「已是最新」；有变更打开确认弹窗（勾选默认全选、文件名、skill 名、新增/更新徽标、变更字段中文标签、全选/全不选、底部「同步 N 项」）；确认后调 syncDocs(slugs)，toast 计数并刷新 `skills-paged` / `skills-all`；②删除 category 全部 UI：列表「分类」列、分类筛选下拉、排序「分类 A→Z」、创建向导与编辑抽屉的分类字段、`categoryLabelMap/normalizeCategory/formatCategory/skillCategoryOptions`、`SkillFormPayload.category`、URL `category` 参数；**保存时不要提交 category**（回归：编辑已有 skill 后其 category 保持原值）；③编辑抽屉 + 创建向导新增「开发者属性」区：两个 checkbox + 下方解释文案（见下）；④列表名称列后追加 `Badge`（全员内置 / 部署执行器，`title` 补全说明） | 解释文案（原文照用）：<br>**全员 bot 默认内置**：「勾选后，所有 bot（含专属助理）在创建与 seed 导入时自动绑定并默认激活该 skill；勾选当刻会回填给现存 bot。取消勾选不会自动解绑已绑定的 bot，需要时请到「Agent 绑定」Tab 手动解绑。」<br>**部署到执行 Agent**：「勾选后，当 Rock 部署绑定了该 skill 的 bot 时，会把该 skill 安装到执行器的 skill 目录（dsh `~/.dsh/skills`、codex `~/.codex/skills`、opencode 项目 `.opencode/skills` / 全局 `~/.config/opencode/skills`），供执行 agent 使用。适合工作指导类 skill（如 seagull-bot-rd-worker）。」 | 手动点检测→勾选→同步全链路通过；页面无「分类」字样；保存后 DB category 不变 |
| `app/backend/apps/agents/src/modules/skills/skill.service.spec.ts` | 新增用例：检测 new/updated、`changedFields` 命中 content/新字段、按 slugs 同步只动选中、`builtinForAllBots` 触发 `agentModel.updateMany` | jest | `npm run test -- skill.service` 通过 |
| `app/backend/apps/agents/src/modules/agents/agent.service.spec.ts` | 新增用例：`createAgent` 从 `builtinForAllBots` 查询注入（含专属助理），无内置 skill 时不报错 | jest | 通过 |

### 5.2 REQ-0208（Rock 端，`workspace/rock` 独立仓库）

| 文件（新增/修改） | 改动要点 | 关键数据结构 / 接口契约 | 验收点 |
|---|---|---|---|
| `packages/rock/rock-bot-manager/src/types.ts` | 新增 `DeploySkill { slug; name; description?; contentHash?; markdown }`；`BotDeploymentRow` 增可选 `deployedSkills?: string[]` | — | 类型导出可用 |
| `packages/rock/rock-bot-manager/src/deploy-skills.ts`（新增） | `resolveDeploySkills(record, botId): Promise<DeploySkill[]>`：`GET {record.baseUrl}/v1/bots/{id}/deploy-skills`（`authorization: Bearer {record.key}`），非 2xx / 非数组 → 抛错（带状态码）；`deploySkillsPromptSection(skills)`：生成清单 JSON + 安装指引文本（只做文本，不写文件） | `resolveDeploySkills(record: { baseUrl: string; key: string }, botId: string)` | 200 解析、非 2xx 抛错、空列表返回 `[]` |
| `packages/rock/rock-bot-manager/src/index.ts` | ①`launchDeploy`：会话创建前用 `optionalOnboarding().getRecord()` 拉 `deploySkills`（无 record 直接失败并给诊断）；拉取失败 → `settleDeploy(id,'failed',...)`，**不再发起部署会话**；②`deployPrompt()` 增一段：`deploySkills` 数组（完整 markdown）+ 「按 rock-config-<tool> 的 skill 安装章节逐个安装；清单为空则跳过」；③`settleDeploy` 成功时把 `deploySkills.map(s => s.slug)` 持久化进 deployment 记录 `deployedSkills`；④日志打印拉取到的 slug 列表 | `deployPrompt(bot: ResolvedDeployBot & { deploySkills: DeploySkill[] })` | 无部署 skill 的 bot 部署行为不变；有则 prompt 含清单；拉取失败显示为部署失败 |
| `packages/rock/rock-bot-manager/tests/deploy-skills.spec.ts`（新增） | 单测：mock fetch 验证 URL/鉴权头、200 解析、非 2xx 抛错、空列表、prompt 段落包含每个 slug 与 markdown | vitest（沿用现有 tests 风格） | 单测通过 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0207 | Skill 管理优化（Seagull 端）：seed 检测同步 + 隐藏类别 + 全员内置/部署执行器属性 + `/v1/bots/:id/deploy-skills` | [REQ-0207_SKILL_SEED_DETECT_AND_FLAGS.md](../requirement/REQ-0207_SKILL_SEED_DETECT_AND_FLAGS.md) | draft |
| REQ-0208 | Rock 端：部署 bot 时按 `deployToExecutor` 拉取并安装执行器 skill | [REQ-0208_ROCK_DEPLOY_EXECUTOR_SKILLS.md](../requirement/REQ-0208_ROCK_DEPLOY_EXECUTOR_SKILLS.md) | draft |

## 7. 关键影响点

- **后端**：Skill schema/服务/控制器、bootstrap 三个加载器、AgentService 建 bot 路径、LLM Proxy 新增 bot 级端点。
- **前端**：Skills 页（按钮 + 弹窗 + 表单 + 列表列）、skillService、types。
- **数据库**：`agent_skills` 新增两字段（含索引）；存量 bot 被 `$addToSet` 回填内置 skill；manifest 版本 8 触发 migration。
- **API**：新增 `GET /skills/docs/changes`、`POST /skills/docs/sync`（body 扩展）、`GET /v1/bots/:agentBotId/deploy-skills`。
- **Rock**：`rock-bot-manager` 部署链路新增一次云调用 + prompt 扩充 + 部署记录字段；3 份 rock-config skill 文档 §4 改写。
- **文档**：AGENT_SKILL / CONNECTOR / AGENTS_API / 本 plan / 两个 requirement / dailylog。

## 8. 风险与依赖

1. **seed 即真相源**：检测同步会覆盖在 UI 手改过的同名 skill（这类 skill 每次 manifest migration 也会被覆盖）。弹窗需明确「同步将覆盖系统中同名 skill」。
2. **删除不同步**：seed 文件删除不删库，仅在检测结果里不出现（本轮不做删除，避免误删）。
3. **`docs/skill` 不再进库**：`docs/skill/*.md` 从此只作为文档，`SKILL_DOCS_DIR` 保留为逃生口。
4. **主工作区有未提交改动**：当前 `main` 工作区存在一批未提交改动（`AGENTS.md`、`agent-tool-handler.service.ts`、`skill-seed-loader.ts`、`manifest.json`、`rock-config-*.md`、`roles.json`、`BOOTSTRAP.md`，以及未跟踪的 `app/data/seed/skills/seagull-bot-rd-worker.md`），其中 `rock-config-*.md` 的 §4 是「硬编码 slug + skill_get」的旧方案。开发必须在独立 worktree 进行、**不得覆盖/回滚主工作区改动**；需要的未跟踪 seed 文件从主工作区复制。本 plan 落地后，旧 §4 方案即被数据驱动方案取代，需与用户确认是否废弃该部分未提交改动。
5. **跨仓库**：REQ-0208 只改 `workspace/rock`（Rock 自己的分支与 AGENTS.md 规范）；REQ-0207 只改 seagull 仓库。两者应同批发布，避免中间版本「部署不装 skill」。
6. **依赖**：REQ-0208 依赖 REQ-0207 的 `/v1/bots/:id/deploy-skills` 契约（可按契约先行实现，联调前确认端点已上线）。
