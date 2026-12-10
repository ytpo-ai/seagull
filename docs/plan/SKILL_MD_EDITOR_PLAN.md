# Plan: Skill 编辑体验重构（Markdown 双模式 + 系统属性分离）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0293 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-12-10 |

## 2. 背景

Skill 本身是一份 Markdown 文档（frontmatter + 正文）。当前编辑抽屉「编辑」Tab 只有一个「完整 md」裸 `textarea` + 右侧零散表单，存在以下问题：

1. 正文与 frontmatter 混在一个文本框里，编辑不友好；
2. 系统内部属性（`status`/`projectId`/`builtinForAllBots`/`deployToExecutor`）与激活标签（`{level}:{label}:{rule}`）混在 frontmatter / `tags` 里，文档与系统逻辑边界不清；
3. 无法只改正文或只改 frontmatter，缺乏「全文 / 正文」两种编辑视角。

本计划把 Skill 编辑重构为「左文档（全文/正文双模式）+ 右系统属性」两区结构，并把系统属性彻底移出 md frontmatter、激活标签独立成字段。

## 3. 目标

1. **两种编辑模式**：全文编辑（frontmatter + 正文一个 md 编辑器，frontmatter 可自由加字段）与正文编辑（正文 md + 格式化信息结构化表单）。
2. **左右两区**：左区放「全文编辑」或「正文编辑 + 格式化信息」，右区放系统属性。
3. **md frontmatter 只保留**：`name` / `description` / `tags`(普通标签) / `metadata`（+ 自由扩展字段折叠进 `metadata`）。
4. **系统属性只进 DB、右区编辑**：`projectId` / `status` / `builtinForAllBots` / `deployToExecutor` / `activationTags`。
5. **激活标签独立存储**：新增 `activationTags` 字段，`tags` 只放普通标签；运行时激活匹配改读 `activationTags`。

## 4. 执行步骤

1. [ ] 后端 schema：`agent_skills` 新增 `activationTags` 字段，`tags` 语义收紧为普通标签。
2. [ ] 后端解析：`toLoadedSkillDoc` / `buildSkillSeedDoc` 收敛——系统属性不再读顶层 frontmatter；`deployToExecutor`/`builtinForAllBots` 从 `metadata` 读取并剥离；非标准 frontmatter 字段折叠进 `metadata`。
3. [ ] 后端 service/controller：create/update 支持 `activationTags`；「检测 Skills」检测与同步只比对/回写文档字段；运行时激活匹配改读 `activationTags`；`EnabledAgentSkillContext` 增加 `activationTags`。
4. [ ] 一次性迁移脚本 + seed 文件迁移：存量 `tags` 拆出激活标签到 `activationTags`；`app/data/seed/skills/*.md` frontmatter 移除系统属性、`deployToExecutor`/`builtinForAllBots` 下沉到 `metadata`。
5. [ ] 前端类型与服务：`Skill` 增加 `activationTags`；`parseSkillDoc` 返回契约收敛；create/update 支持 `activationTags`。
6. [ ] 前端 UI：编辑抽屉 + 新建向导重构为左（全文/正文两模式）+ 右（系统属性），`TagsEditor` 拆为「普通标签」与「激活标签编辑器」。
7. [ ] 测试 + 文档：补单测（激活匹配/解析/sync），更新 `AGENT_SKILL` 功能文档与 `AGENTS_API` 契约。

## 5. 文件级实施指导

> development 在独立 session 执行，以下逐文件说明为唯一上下文来源。

### 5.1 后端

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/agent-skill.schema.ts` | 新增 `activationTags?: string[]`（默认 `[]`，可选加索引）；`tags` 注释更新为「普通标签」 | `@Prop({ type: [String], default: [] }) activationTags?: string[]` | schema 编译通过，新字段可读写 |
| `app/backend/apps/agents/src/modules/skills/skill-doc-loader.service.ts` | `toLoadedSkillDoc` 不再读顶层 `status`/`projectId`/`builtinForAllBots`/`deployToExecutor`/`perBotIdentity`；从 `metadata` 读 `deployToExecutor`/`builtinForAllBots`（`normalizeBooleanFlag`）并**从 metadata 中剥离**；非标准 frontmatter 顶层字段折叠进 `metadata`；`LoadedSkillDoc` 保留 `builtinForAllBots`/`deployToExecutor` 字段（供 seed 导入），`parseContent` 返回体去掉 status/projectId/flags | `LoadedSkillDoc` 增删字段；`buildSkillSeedDoc` 仍映射 `builtinForAllBots`/`deployToExecutor` → DB 字段 | `/skills/parse` 对带 `metadata.deployToExecutor: true` 的 md 返回 `deployToExecutor: true` 且 `metadata` 不含该键 |
| `app/backend/apps/agents/src/modules/skills/skill.controller.ts` | `POST /skills` DTO 增加 `activationTags?: string[]`；`PUT` 已是 `Record<string, any>` 无需改 | `createSkill body.activationTags` | 创建/更新可传 `activationTags` |
| `app/backend/apps/agents/src/modules/skills/skill.service.ts` | `CreateSkillInput` 增 `activationTags`；`createSkill` 写 `activationTags`（`uniqueStrings`）；`updateSkill` 处理 `activationTags`（`hasOwnProperty` 判定 + 空则 `$unset`）；`cacheSkillIndex` payload 增 `activationTags`；`detectSkillDocChanges`/`syncSingleSkillDoc`/`collectChangedFields` 去掉 `status`/`projectId`/`builtinForAllBots`/`deployToExecutor`/`perBotIdentity` 的比对与回写（update 只写文档字段，insert 可写系统属性初始默认值） | `collectChangedFields` 只比对 `name/description/tags/metadata/content/contentType/contentHash/contentSize`（+category 兼容） | 「检测 Skills」不再因系统属性差异误报变更 |
| `app/backend/apps/agents/src/modules/agents/context/context-strategy.service.ts` | tags 模式匹配：`parseLeveledActivationTags(skill.activationTags || [])` 替代 `skill.tags` | `EnabledAgentSkillContext.activationTags` | 激活匹配按 `activationTags` 生效，单测覆盖 |
| `app/backend/apps/agents/src/modules/agents/agent.types.ts` | `EnabledAgentSkillContext` 增 `activationTags?: string[]` | — | 类型通过 |
| `app/backend/apps/agents/src/modules/agents/agent-executor.service.ts` | `getEnabledSkillsForAgent` 构建 context 时填充 `activationTags: skill.activationTags || []` | — | 运行时注入不回归 |
| `app/backend/scripts/migrate/skill-activation-tags-split.ts`（新增） | 一次性迁移：① 对每条 `agent_skills`，把 `tags` 中匹配 `{level}:{label}:{rule}` 的项迁入 `activationTags`，普通标签留 `tags`；② 若 `metadata` 含 `deployToExecutor`/`builtinForAllBots`，写入 DB 对应字段并从 `metadata` 剥离 | 参照 `scripts/migrate/remove-agent-permissions.ts` 的结构 | 迁移后激活标签独立、`tags` 只余普通标签、flags 值不丢 |
| `app/backend/scripts/bootstrap/skill-seed-loader.ts` | 无需改（`buildSkillSeedDoc` 仍输出系统属性字段，现在值来自 metadata） | — | bootstrap 后 rd-worker `deployToExecutor=true` 不丢 |

### 5.2 seed 文件迁移

| 文件 | 改动要点 |
|---|---|
| `app/data/seed/skills/*.md`（15 个） | frontmatter 移除顶层 `status` / `projectId` / `builtinForAllBots` / `deployToExecutor` / `perBotIdentity`；`deployToExecutor: true` / `builtinForAllBots: true` 下沉到 `metadata` 块（如 `metadata.deployToExecutor: true`）；`category` 保留现状（不在本次范围） |

### 5.3 前端

| 文件 | 改动要点 | 关键契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/types/index.ts` | `Skill` 增加 `activationTags?: string[]` | — | 类型通过 |
| `app/frontend/src/services/skillService.ts` | `parseSkillDoc` 返回类型去掉 `status`/`projectId`/`builtinForAllBots`/`deployToExecutor`（保留 `name/description/tags/metadata/content/sourceHash/raw`）；create/update payload 支持 `activationTags` | — | 编译通过 |
| `app/frontend/src/pages/Skills.tsx` | `SkillDetailDrawer` 的「编辑」Tab 重构为左右两区：左区模式切换（全文 = 一个 md 编辑器编辑 `rawMd`；正文 = 正文 md + 格式化信息表单 name/description/普通标签/metadata 的 YAML/JSON 文本域）；右区 = 项目/状态/全员内置/部署执行器 + 激活标签编辑器。`TagsEditor` 拆为 `PlainTagsEditor`（写 `tags`）与 `ActivationTagsEditor`（写 `activationTags`，复用现有 `ActivationTagDraft` 结构）。保存：全文模式走 `parseSkillDoc(fullMd)`；正文模式直接组装 content+frontmatter+metadata 并重新序列化生成 `rawMd`（`metadata.rawMd`）。`SkillCreateWizard` 第二步同构重构 | 保存 payload：`{ name, description, tags, metadata, content, activationTags, projectId, status, builtinForAllBots, deployToExecutor }` | 两模式切换、左文档右属性、保存后 tags 只余普通标签、activationTags 独立持久化 |

### 5.4 测试与文档

| 文件 | 改动要点 |
|---|---|
| `app/backend/apps/agents/src/modules/agents/context/context-strategy.service.spec.ts` | 激活匹配用例改为读 `activationTags` |
| `app/backend/apps/agents/src/modules/skills/skill.service.spec.ts` | 增 create/update 的 `activationTags` 用例、sync 不回写系统属性用例 |
| `app/backend/apps/agents/src/modules/skills/skill-doc-loader.service.ts`（或新增 spec） | 解析不再产出系统属性、metadata 剥离 seed flags 的用例 |
| `docs/feature/AGENT_SKILL.md` | 更新数据结构（activationTags 独立）、核心逻辑（激活匹配读 activationTags）、前端交互约定（双模式 + 右区系统属性）、需求追溯表 |
| `docs/api/AGENTS_API.md` | 更新 `/skills/parse`、`/skills` CRUD 契约（activationTags + 系统属性出 frontmatter） |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0216 | Skill 编辑体验重构（双模式 + 系统属性分离 + 激活标签独立） | [链接](../requirement/REQ-0216_SKILL_MD_EDITOR.md) | done |
| REQ-0217 | Skill 编辑器增强（全文 bug 修复 + 接入 @uiw/react-md-editor） | [链接](../requirement/REQ-0217_SKILL_MD_EDITOR_INTEGRATION.md) | done |
| REQ-0218 | 任务描述编辑 Markdown 化（编辑/新建弹窗 + 详情渲染） | [链接](../requirement/REQ-0218_TASK_DESCRIPTION_MD_EDITOR.md) | draft |

## 7. 关键影响点

- **后端**：`skill-doc-loader.service.ts`、`skill.service.ts`、`context-strategy.service.ts`、`agent-executor.service.ts`
- **前端**：`Skills.tsx`、`skillService.ts`、`types/index.ts`
- **数据库**：`agent_skills` 新增 `activationTags` 字段 + 一次性迁移
- **API**：`/skills/parse` 返回契约收敛；`/skills` create/update 增 `activationTags`
- **文档**：`AGENT_SKILL`、`AGENTS_API`

## 8. 风险与依赖

- **运行时激活匹配回归风险**：迁移前后激活行为需一致，靠单测 + 迁移脚本保证；迁移脚本可重复执行（幂等）。
- **seed 系统属性默认值**：`deployToExecutor`/`builtinForAllBots` 以 `metadata` 承载，仅 seed 首次 insert 时提取为 DB 初始值；后续 sync 不回写（DB 为准、右区编辑）。fresh bootstrap 后 rd-worker 仍须 `deployToExecutor=true`。
- **历史 rawMd 兼容**：存量 skill 的 `metadata.rawMd` 仍含旧 frontmatter（含系统属性），「全文编辑」首次打开可展示旧内容；保存时按新格式重序列化即可，无需强制清理存量 rawMd（迁移脚本可选做剥离）。
- **category 不在本次范围**：仍从 frontmatter 读取、默认 `general`、前端已隐藏，不强制迁移。

## 9. 备注

- 本次仅覆盖 Skill；「任务（task）等其他 Markdown 编辑」按用户要求后续再对齐，复用同一套左右两区 + 双模式思路。
- 迁移脚本位置遵循现有约定：`app/backend/scripts/migrate/`。

## 10. Enhance 修订（2026-12-10，REQ-0217）

REQ-0216 落地后反馈两点改进，本次以 enhance 方式在原有 PLAN-0293 上增补（不新建 plan）：

1. **Bug：全文编辑只显示正文** —— `SkillDetailDrawer` 初始化 `fullMd` 用 `skill.metadata.rawMd || skill.content`（`Skills.tsx` 约 L1099），存量 skill 的 `metadata.rawMd` 缺失/为空时回退到 `content`（仅正文），「全文」模式看不到 frontmatter。修复：rawMd 缺失时用 `buildSkillMarkdown({ name, description, tags, metadata, content })` 重建全文。
2. **正文编辑接入专业 Markdown 编辑器** —— 当前正文/全文均用裸 `<textarea>`，无工具栏/预览。正文模式改用 `@uiw/react-md-editor`（`preview="edit"`，纯编辑带工具栏）；全文模式保持等宽 textarea（含 YAML frontmatter，非 markdown，不做预览）。
3. **插件选型**：选定 `@uiw/react-md-editor`（v4.2.x，peer `react>=16.8`，本项目 React 18.2 兼容）。理由：无 CodeMirror/Monaco 引擎（轻量）、自带 `MDEditor.Markdown` 纯预览子组件、GFM + 深色模式 + 自定义工具栏 + TS。备选 `react-markdown-editor-lite`（需另配渲染器）、`react-simplemde-editor`（内置 CodeMirror 5，不轻）均不选。
4. **任务描述编辑（WorkQueue.tsx）留接口、本次不做**：任务描述后续走「默认 markdown 浏览 + 编辑 + 预览按钮」，本次仅封装可复用组件/约定，不改 `WorkQueue.tsx`。
5. **模式切换双向全量同步**：当前 `switchDocMode` 只交换 body，name/description/普通标签/metadata 在切换时丢/不一致（正文改 name → 切全文仍是旧 name → 全文保存会覆盖）。修复：正文→全文用 `buildSkillMarkdown({ name, description, tags, metadata, content })` 重建全文（而非只换 body）；全文→正文解析 frontmatter + 正文，回填 `form` 的 name/description/tags/metadata/content（复用 `/skills/parse` 或轻量前端 frontmatter 解析器）。
6. **激活标签并入「开发者属性」编辑区**：激活标签编辑器移入 `DeveloperFlagsEditor`（开发者属性容器），并像「全员 bot 默认内置」那样把激活标签说明（`activationTagTip`）以可见文本展示；`ActivationTagsEditor` 移除自带「激活标签」标题与 info 图标（说明文案上移到开发者属性区）。

### 文件级指导（development 唯一上下文）

| 文件（新增/修改） | 改动要点 | 验收点 |
|---|---|---|
| `app/frontend/package.json` | 增 `@uiw/react-md-editor`（`^4.2.0`） | 依赖可安装 |
| `app/frontend/src/main.tsx`（或入口） | 引入 `@uiw/react-md-editor/markdown-editor.css` + `@uiw/react-markdown-preview/markdown.css` | 编辑器样式正常、工具栏可见 |
| `app/frontend/src/pages/Skills.tsx` | ① `SkillDetailDrawer` 初始化 `fullMd`：`metadata.rawMd` 缺失时用 `buildSkillMarkdown` 重建（约 L1099）；② 正文模式 `<textarea>`（约 L1208、L1669）换成 `<MDEditor preview="edit" value={form.content} onChange={(v) => setForm({ ...form, content: v || '' })} data-color-mode="dark" height={300} />`；③ 全文模式维持现有等宽 `<textarea>` 不变；④ `switchDocMode` 双向全量同步：正文→全文用 `buildSkillMarkdown` 重建（而非只换 body），全文→正文解析 frontmatter 回填 `form` 的 name/description/tags/metadata/content；⑤ 激活标签并入 `DeveloperFlagsEditor`（开发者属性区）并展示 `activationTagTip` 说明文案 | 存量 skill「全文」显示 frontmatter+正文；正文模式工具栏/编辑可用；正文↔全文切换后结构化字段一致、无丢改动；激活标签在开发者属性区显示并带说明文案；`npx tsc --noEmit` + `npm run build` 通过 |
| （可选）`app/frontend/src/components/ui/MarkdownEditor.tsx` | 抽轻量受控组件（默认 `preview="edit"`，预留 `preview`/`readOnly` props 供任务描述后续复用） | 组件可被 Skills 引用、后续可被 WorkQueue 复用 |

> 类型注意：`MDEditor` 的 `onChange` 签名为 `(value?: string) => void`，需包一层 `v || ''`；深色模式用 `data-color-mode="dark"` 跟随应用主题。

## 11. Enhance 修订（2026-12-11，REQ-0218）

任务描述编辑 Markdown 化（§9 预留项）。用户要求把任务管理「任务/需求描述」从纯文本 `textarea` 改为 Markdown 编辑 + 展示，复用 REQ-0217 沉淀的 `MarkdownEditor` 组件与 `@uiw` 依赖。范围（已与用户确认）：

1. **编辑**：`EditTaskModal` 与 `CreateTaskModal` 的「描述」由 `<Textarea>` 改为 `MarkdownEditor`（带工具栏纯编辑）。
2. **展示**：`TaskDetailModal` 的描述由纯文本 `<p>` 改为 `MarkdownPreview`（Markdown 渲染）；列表行保持纯文本 `line-clamp-2`（不渲染，避免标题/列表/代码块被截断难看）。
3. 不改后端 / 数据库 / API：`description` 仍为字符串字段，`create`/`update` payload 仍走 `description.trim()`；存量纯文本描述在 Markdown 渲染下向后兼容（渲染为普通段落）。

### 文件级指导（development 唯一上下文）

| 文件（新增/修改） | 改动要点 | 验收点 |
|---|---|---|
| `app/frontend/src/components/ui/MarkdownPreview.tsx`（新增） | 可复用 Markdown 预览组件，包装 `@uiw/react-markdown-preview`：受控 `source: string`、外层 `data-color-mode="light"`、空源返回 `null`、透传 `className`/`style` | 组件可 import；空/非空渲染正常 |
| `app/frontend/src/components/ui/index.ts` | `export * from './MarkdownPreview'` | 可从 `../components/ui` 统一 import |
| `app/frontend/src/pages/WorkQueue.tsx` | ① import 增 `MarkdownEditor`、`MarkdownPreview`（`Textarea` 保留，L2232/L2279 验收/阻塞备注仍用）；② `EditTaskModal` 描述（约 L1391-1396）`<Textarea>` → `<MarkdownEditor value={description} onChange={setDescription} height={300} />`；③ `CreateTaskModal` 描述（约 L1768-1774）同样替换；④ `TaskDetailModal` 描述（约 L1133）`<p>{item.description}</p>` → `<MarkdownPreview source={item.description} />`；⑤ 列表行（约 L1058）保持纯文本不变 | 编辑/新建描述为带工具栏 Markdown 编辑器；详情描述 Markdown 渲染；列表行仍纯文本；`npx tsc --noEmit` + `npm run build` 通过 |

> 主题约定：编辑器与预览均用 `data-color-mode="light"`（与 `MarkdownEditor` 现状一致）。`MarkdownEditor` 的 `onChange` 已是 `(value: string) => void`（组件内已包 `?? ''`），无需再包。
