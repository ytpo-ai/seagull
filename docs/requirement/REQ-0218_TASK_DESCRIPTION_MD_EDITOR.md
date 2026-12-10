# Requirement: REQ-0218_TASK_DESCRIPTION_MD_EDITOR

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0218 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [SKILL_MD_EDITOR_PLAN](../plan/SKILL_MD_EDITOR_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-12-11 |
| 最后更新 | 2026-12-11 |

## 2. 需求描述

### 2.1 背景

PLAN-0293（Skill 编辑体验重构）在 §9 备注中预留了「任务（task）等其他 Markdown 编辑」；REQ-0217 备注进一步明确：任务描述（`WorkQueue.tsx` 的 `TaskDetailModal` 浏览态 + `EditTaskModal`/`CreateTaskModal` 编辑态）后续复用同一 `@uiw/react-md-editor` 能力。用户现提出该诉求：参考 Skill「正文编辑」的 Markdown 编辑，把任务管理的「任务/需求描述」改为 Markdown 格式编辑与展示。

当前任务描述的编辑与展示均为纯文本：编辑页/新建页用 `<Textarea>`，详情页用纯文本 `<p>`，无法承载标题、列表、代码块等结构化内容。

### 2.2 目标

1. **编辑**：`EditTaskModal`（编辑任务/需求）与 `CreateTaskModal`（新建任务/需求/子任务）的「描述」字段由 `<Textarea>` 改为 `MarkdownEditor`（复用 `@uiw/react-md-editor`，带工具栏纯编辑）。
2. **展示**：`TaskDetailModal`（详情）的描述由纯文本 `<p>` 改为 `MarkdownPreview`（Markdown 渲染）。
3. **新增可复用组件** `MarkdownPreview`（包装 `@uiw/react-markdown-preview`），与 `MarkdownEditor` 并列于 `components/ui`。
4. 列表行描述保持纯文本 `line-clamp-2`，不做 Markdown 渲染（避免标题/列表/代码块被截断难看）。
5. 不改后端 / 数据库 / API：`description` 仍为字符串字段，`create`/`update` payload 仍走 `description.trim()`；存量纯文本描述向后兼容（Markdown 渲染为普通段落）。

### 2.3 验收条件

- [ ] `EditTaskModal` 与 `CreateTaskModal` 的「描述」显示为带工具栏的 Markdown 编辑器，输入/编辑正常。
- [ ] `TaskDetailModal` 的描述按 Markdown 渲染（标题/列表/加粗/代码块等生效）。
- [ ] 列表行描述仍为纯文本 `line-clamp-2`，无 Markdown 语法残留。
- [ ] 保存/创建逻辑不回归：payload 仍 `description.trim()`，空描述仍为 `undefined`。
- [ ] 新增 `MarkdownPreview` 组件可从 `../components/ui` 统一 import，空源返回 `null`。
- [ ] 前端 `npx tsc --noEmit` 与 `npm run build` 通过；Markdown 编辑器/预览样式正常加载。

## 3. 技术方案摘要

- 复用 REQ-0217 已接入的 `@uiw/react-md-editor`（编辑）与新增 `@uiw/react-markdown-preview`（预览，依赖已在 `package.json`、样式已在 `main.tsx` 引入）。
- 新增 `app/frontend/src/components/ui/MarkdownPreview.tsx`：包装 `@uiw/react-markdown-preview`，受控 `source`、`data-color-mode="light"`、空源返回 `null`。
- `WorkQueue.tsx`：编辑/新建弹窗描述换 `MarkdownEditor`（`height={300}`），详情描述换 `MarkdownPreview`，列表行不动；`Textarea` import 保留（验收/阻塞备注仍用）。
- 主题统一 `data-color-mode="light"`（与 `MarkdownEditor` 现状一致）。
- 详细逐文件改动见 [SKILL_MD_EDITOR_PLAN §11](../plan/SKILL_MD_EDITOR_PLAN.md)。

### 影响范围

- **后端**：无
- **前端**：`app/frontend/src/components/ui/MarkdownPreview.tsx`（新增）、`app/frontend/src/components/ui/index.ts`、`app/frontend/src/pages/WorkQueue.tsx`
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0218_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 属 enhance：复用 PLAN-0293（不新建 plan），Plan 分支 `PLAN-0293/feat/task-description-md-editor`。
- 存量任务描述为纯文本，Markdown 渲染下作为普通段落展示，无需数据迁移。
