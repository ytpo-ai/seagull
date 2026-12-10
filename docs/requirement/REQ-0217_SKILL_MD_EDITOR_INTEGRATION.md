# Requirement: REQ-0217_SKILL_MD_EDITOR_INTEGRATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0217 |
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

REQ-0216（Skill 编辑体验重构）落地后反馈两点不足：

1. **全文编辑仍只显示正文**：`SkillDetailDrawer` 初始化全文内容时用 `metadata.rawMd || content`，存量 skill 的 `metadata.rawMd` 缺失/为空时会回退到 `content`（仅正文），导致「全文」模式看不到 frontmatter。
2. **编辑体验不专业**：正文/全文编辑区均为裸 `<textarea>`，无工具栏、无预览，不符合「专业 Markdown 编辑」预期。

### 2.2 目标

1. 修复「全文」模式只显示正文的问题：`metadata.rawMd` 缺失时用文档字段重建全文（frontmatter + 正文）。
2. 正文模式接入专业 Markdown 编辑器 `@uiw/react-md-editor`（纯编辑 `preview="edit"`，带工具栏）；全文模式保持等宽 textarea（含 YAML frontmatter，非 markdown）。
3. 引入 `@uiw/react-md-editor` 依赖与全局样式；为后续「任务描述编辑」复用留出轻量受控组件接口（本次不改 WorkQueue.tsx）。
4. 模式切换双向全量同步：正文↔全文切换时 name/description/普通标签/metadata/content 保持一致，避免切换模式丢改动。
5. 激活标签并入「开发者属性」编辑区，并展示说明文案（同「全员 bot 默认内置」的说明样式）。

### 2.3 验收条件

- [ ] 存量 skill（`metadata.rawMd` 缺失）打开编辑抽屉「全文」模式时，编辑区显示 frontmatter + 正文（不再是只有正文）。
- [ ] 正文模式显示 `@uiw/react-md-editor`（工具栏可用，纯编辑无预览）；全文模式仍为等宽 textarea。
- [ ] 正文/全文保存逻辑不回归（正文模式仍走 buildSkillMarkdown 重序列化、全文模式仍走 parseSkillDoc）。
- [ ] 模式切换双向同步：正文改 name 后切到全文，frontmatter 反映该 name；全文改 frontmatter 后切到正文，结构化字段反映该改动。
- [ ] 激活标签在「开发者属性」区内显示，且说明文案可见；编辑抽屉与新建向导一致。
- [ ] 前端 `npx tsc --noEmit` 与 `npm run build` 通过；编辑器样式正常加载。

## 3. 技术方案摘要

- 选型：`@uiw/react-md-editor`（v4.2.x，peer `react>=16.8`，本项目 React 18.2 兼容）。理由：无 CodeMirror/Monaco 引擎（轻量）、自带 `MDEditor.Markdown` 纯预览子组件、GFM + 深色模式 + 自定义工具栏 + TS。备选 react-markdown-editor-lite（需另配渲染器）、react-simplemde-editor（内置 CodeMirror 5，不轻）均不选。
- 依赖：`app/frontend/package.json` 增 `@uiw/react-md-editor`；入口引入 `markdown-editor.css` + `@uiw/react-markdown-preview/markdown.css`。
- 正文模式：`<MDEditor preview="edit" value={form.content} onChange={(v)=>setForm({...form,content:v||''})} data-color-mode="dark" height={300} />`（`onChange` 需包 `v || ''`）。
- 全文模式 bug 修复：初始化 `fullMd` 时 `metadata.rawMd` 缺失则 `buildSkillMarkdown({name,description,tags,metadata,content})` 重建。
- 模式切换同步：正文→全文 `buildSkillMarkdown` 重建；全文→正文解析 frontmatter 回填 form（复用 `/skills/parse` 或前端轻量 frontmatter 解析器）。
- 激活标签并入开发者属性区：`DeveloperFlagsEditor` 增 `activationTags`/`onActivationTagsChange`，展示 `activationTagTip` 说明文案；`ActivationTagsEditor` 移除自带标题。
- 详细逐文件改动见 [SKILL_MD_EDITOR_PLAN §10](../plan/SKILL_MD_EDITOR_PLAN.md)。

### 影响范围

- **后端**：无
- **前端**：`app/frontend/package.json`、`app/frontend/src/main.tsx`（或入口）、`app/frontend/src/pages/Skills.tsx`、（可选）`app/frontend/src/components/ui/MarkdownEditor.tsx`
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0217_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 任务描述编辑（WorkQueue.tsx：TaskDetailModal 浏览态 + EditTaskModal/CreateTaskModal 编辑态）后续复用同一 `@uiw/react-md-editor`（`MDEditor.Markdown` 渲染 + `preview` 预览按钮），本次不实现，仅在本方案留好组件接口。
