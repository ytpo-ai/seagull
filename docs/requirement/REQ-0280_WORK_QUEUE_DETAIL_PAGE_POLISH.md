# Requirement: REQ-0280_WORK_QUEUE_DETAIL_PAGE_POLISH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0280 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-7ff3cded-9c4c-4bff-a91c-48ea13c5b4f5 |
| 状态 | in-review |
| 创建日期 | 2026-12-30 |
| 最后更新 | 2026-12-30 |

## 2. 需求描述

### 2.1 背景

工作队列详情页（REQ-0277 新增，`/work-queue/:id`）上线后有三处体验问题：状态跟踪被独立成 tab 打断阅读；流程跟踪中「进入执行中」的历史显示为「人工 · 指派」，未归因到执行 bot；描述以渲染后的 Markdown 显示，标题/内容字号过大。

### 2.2 目标

1. 去掉「状态跟踪」独立 tab，将状态跟踪并入「基础信息」，置于任务标题上方。
2. 流程跟踪「进入执行中」的历史正确显示为「<执行 bot 名> · 执行」，而非「人工 · 指派」。
3. 详情页任务描述显示原文（纯文本），不渲染 Markdown。

### 2.3 验收条件

- [x] 详情页无「基础信息/状态跟踪」tab，为单一滚动布局；状态跟踪表格位于任务标题上方。
- [x] 流程跟踪中「进入执行中」条目显示执行 bot 名称 +「执行」动作，不再出现「人工 · 指派」。
- [x] 详情页描述以纯文本（保留换行）显示原文，不再渲染 Markdown 标题/加粗等格式。

## 3. 技术方案摘要

### 变更 1（前端 `WorkItemDetailPage.tsx`）

- 删除 `activeTab` state 与 tab 栏（约 40、216-238 行）及 `{activeTab === 'basic'/'tracking' && ...}` 包裹，改为单列。
- 将状态跟踪表格（约 360-411 行）上移到字段网格之后、任务标题（约 251 行 `h2`）之前，加「状态跟踪」小节标题。

### 变更 2（后端 + 前端）

- 根因：`work-queue.service.ts` 的 `run()` 默认 `audit ?? { source:'human-api', actorType:'human', actorId:'' }`，且 action 记 `'assigned'`；`connector-gateway.service.ts` 的 `runTask()` 未传 audit → 显示「人工 · 指派」。
- 修复：`run()` 进入 in-progress 时 action 用 `'run'`（新增到 `WorkItemAction` 枚举）、actor 归因到执行 bot（`executorId`）；默认 audit 的 actor 用 `executorId`。前端 `work-queue-display.ts` 补 `ACTION_LABELS['run']='执行'` 与 `historyStatusOf` 的 `'run'→'in-progress'`。

### 变更 3（前端 `WorkItemDetailPage.tsx`）

- `MarkdownPreview source={item.description}`（约 253 行）改为纯文本块：`<div className="mb-4 text-sm text-foreground whitespace-pre-wrap break-words">{item.description}</div>`；移除不再使用的 `MarkdownPreview` 导入。

### 影响范围

- **后端**：`work-item.schema.ts`（新增 `run` 动作）、`work-queue.service.ts`（`run()` audit/action）。
- **前端**：`WorkItemDetailPage.tsx`、`lib/work-queue-display.ts`。
- **数据库**：无迁移（新增枚举值向后兼容）。
- **API**：无端点变更。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0280_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 分支：`PLAN-0313/feat/work-queue-ui-simplify`。
- 变更 2 的历史数据不回补：仅修复新产生的 history；已存在的「人工 · 指派」旧记录维持原样。
