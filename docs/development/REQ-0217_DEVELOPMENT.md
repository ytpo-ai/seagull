# Development: REQ-0217 Skill 编辑器增强（全文 bug 修复 + MDEditor + 双向同步 + 激活标签并入开发者属性）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0217 |
| 所属 Plan | PLAN-0293 |
| 所属 Feature | AGENT_SKILL |
| Agent Name | dsh |
| Agent Session | — |
| 创建日期 | 2026-12-10 |

## 2. 实现摘要

1. **依赖与组件**：前端新增 `@uiw/react-md-editor`（含 `@uiw/react-markdown-preview`），入口 `main.tsx` 引入两处 css；新增可复用 `components/ui/MarkdownEditor.tsx`（`preview="edit"` 纯编辑带工具栏，供 WorkQueue 后续复用）。
2. **全文 bug 修复**：`SkillDetailDrawer` 初始化 `fullMd` 时，`metadata.rawMd` 缺失则用 `buildSkillMarkdown` 重建 frontmatter + 正文。
3. **正文接入 MDEditor**：编辑抽屉 + 新增向导的正文模式裸 `textarea` 换成 `MarkdownEditor`。
4. **模式切换双向全量同步**：`switchDocMode` 正文→全文用 `buildSkillMarkdown` 重建；全文→正文用 `parseSkillDoc` 解析回填 form（保留 importedFrom/sourceHash，失败回退 `splitMd`）。
5. **新增向导全文保存对齐**：`SkillCreateWizard.handleSubmit` 全文分支改为 `parseSkillDoc` 解析（与编辑抽屉一致），并加 `submitting` 状态防重复提交。
6. **激活标签并入开发者属性区**：`DeveloperFlagsEditor` 增 `activationTags`/`onActivationTagsChange`，展示 `activationTagTip` 说明文案；`ActivationTagsEditor` 移除自带标题与 info 图标。

## 3. 测试结果

- 前端 `npx tsc --noEmit` 通过（`noUnusedLocals` 下无报错；顺带移除未使用的 `reassembleMd` 与 `InformationCircleIcon`）。
- 前端 `npm run build`（`tsc && vite build`）通过。
- 无后端/数据库/API 改动。

## 4. 关键文件

- 前端：`app/frontend/package.json`、`app/frontend/pnpm-lock.yaml`、`app/frontend/src/main.tsx`、`app/frontend/src/pages/Skills.tsx`、`app/frontend/src/components/ui/MarkdownEditor.tsx`（新）、`app/frontend/src/components/ui/index.ts`。
- 文档：`docs/plan/SKILL_MD_EDITOR_PLAN.md`、`docs/requirement/REQ-0217_SKILL_MD_EDITOR_INTEGRATION.md`、`docs/feature/AGENT_SKILL.md`。

## 5. 遗留/注意事项

- 任务描述编辑（WorkQueue.tsx）后续复用 `MarkdownEditor`（浏览态 `MDEditor.Markdown` + `preview` 预览按钮），本次未实现。
- `MarkdownEditor` 默认 `data-color-mode="light"`，如需跟随应用深色主题可后续调整。
