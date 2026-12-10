# Development: REQ-0218 任务描述编辑 Markdown 化（编辑/新建弹窗 + 详情渲染）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0218 |
| 所属 Plan | PLAN-0293 |
| 所属 Feature | WORK_QUEUE |
| Agent Name | dsh |
| Agent Session | — |
| 创建日期 | 2026-12-11 |

## 2. 实现摘要

1. **新增可复用组件 `MarkdownPreview`**：`app/frontend/src/components/ui/MarkdownPreview.tsx` 包装 `@uiw/react-markdown-preview`，受控 `source: string`、空源返回 `null`、外层 `data-color-mode="light"`、透传 `className`/`style`；在 `components/ui/index.ts` 统一导出，与 `MarkdownEditor` 并列。
2. **编辑/新建弹窗描述改 MarkdownEditor**：`EditTaskModal` 与 `CreateTaskModal` 的「描述」由 `<Textarea>` 改为 `<MarkdownEditor value={description} onChange={setDescription} height={300} />`（带工具栏纯编辑）。
3. **详情弹窗描述改 MarkdownPreview**：`TaskDetailModal` 的 `<p>{item.description}</p>` 改为 `<MarkdownPreview source={item.description} className="mb-3" />`（Markdown 渲染）。
4. **列表行保持纯文本**：列表行 `line-clamp-2` 描述不动，避免标题/列表/代码块被截断难看。
5. **不改后端/DB/API**：`description` 仍为字符串字段，`create`/`update` payload 仍 `description.trim() || undefined`；`Textarea` import 保留（验收/阻塞备注仍使用）。

## 3. 测试结果

- 前端 `npx tsc --noEmit` 通过（exit 0）。
- 前端 `npm run build`（`tsc && vite build`）通过（2222 modules transformed）。
- 无后端/数据库/API 改动。

## 4. 关键文件

- 前端：`app/frontend/src/components/ui/MarkdownPreview.tsx`（新）、`app/frontend/src/components/ui/index.ts`、`app/frontend/src/pages/WorkQueue.tsx`。
- 文档：`docs/plan/SKILL_MD_EDITOR_PLAN.md`、`docs/requirement/REQ-0218_TASK_DESCRIPTION_MD_EDITOR.md`、`docs/feature/WORK_QUEUE.md`。

## 5. 遗留/注意事项

- 编辑器与预览统一 `data-color-mode="light"`（与 `MarkdownEditor` 现状一致），如需跟随应用深色主题可后续调整。
- 存量任务描述为纯文本，Markdown 渲染下作为普通段落展示，无需数据迁移。
- 本次改动提交于 Plan 分支 `PLAN-0293/feat/task-description-md-editor`，commit `1c7d7bfd`。
