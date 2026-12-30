# Development: REQ-0280_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0280_DEVELOPMENT |
| 关联 Requirement | [REQ-0280](../requirement/REQ-0280_WORK_QUEUE_DETAIL_PAGE_POLISH.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md)（PLAN-0313） |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d38e709baffee7nI6SJ7ZXna50 |
| 开发日期 | 2026-12-30 |
| 状态 | 已完成 |

## 2. 实现摘要

按 REQ-0280 完成工作队列详情页（`/work-queue/:id`）三处优化：

1. **详情页单列化**：去掉「基础信息 / 状态跟踪」双 tab 与 `activeTab` state，改为单一滚动布局；状态跟踪表格上移到字段网格之后、任务标题之前，并加「状态跟踪」小节标题。
2. **流程跟踪 actor/action 修正**：`WorkItemAction` 新增 `'run'`；`work-queue.service.ts` 的 `run()` 进入 `in-progress` 时 history 写 `action: 'run'` 且 actor 归因到执行 bot（`actorType: 'bot'`、`actorId: executorId`），默认 audit 不再落空 human；前端补 `ACTION_LABELS['run'] = '执行'` 与 `historyStatusOf` 的 `run → in-progress` 推断。
3. **描述原文显示**：`WorkItemDetailPage.tsx` 的描述由 `MarkdownPreview` 改为纯文本块（`whitespace-pre-wrap break-words`），移除不再使用的 `MarkdownPreview` 导入。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItemAction` 新增 `'run'` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `run()` 进入 in-progress 时 history 写 `action: 'run'`、`actorType: 'bot'`、`actorId: executorId`；默认 audit 归因到执行 bot |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 补充 `run()` 单测：断言默认 audit 下 action=run、actorType=bot、actorId=executorId |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/pages/WorkItemDetailPage.tsx` | 去除双 tab 改单列；状态跟踪表格移至任务标题上方并加小节标题；描述改纯文本块，移除 `MarkdownPreview` 导入 |
| `app/frontend/src/lib/work-queue-display.ts` | 新增 `ACTION_LABELS['run'] = '执行'`；`historyStatusOf` 增加 `'run' → 'in-progress'` |
| `app/frontend/test/work-queue-display.test.ts` | 补充 `run` 动作文案与状态推断单测 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `WorkItemHistoryEntry.action` 枚举 | 新增 `'run'` 值，向后兼容，无数据迁移 |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过
- 验证说明：
  - 后端单测：`pnpm test -- apps/agents/src/modules/work-queue/work-queue.service.spec.ts --runInBand` → 63/63 通过（含新增 `run` 用例）。
  - 前端构建：`npm run build`（`tsc && vite build`）通过。
  - 前端单测：`bun test test/work-queue-display.test.ts` → 4/4 通过。

## 5. 踩坑记录

- 历史 data 不回补：仅修复新产生的 `run` history；旧的「人工 · 指派」记录保持原样（与 REQ-0280 备注一致）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

**关联文档**

- Plan：[WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md)
- Requirement：[REQ-0280_WORK_QUEUE_DETAIL_PAGE_POLISH](../requirement/REQ-0280_WORK_QUEUE_DETAIL_PAGE_POLISH.md)
