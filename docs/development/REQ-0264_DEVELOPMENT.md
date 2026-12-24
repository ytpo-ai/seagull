# Development: REQ-0264_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0264_DEVELOPMENT |
| 关联 Requirement | [REQ-0264](../requirement/REQ-0264_ROCK_WORK_DETAIL_PAGE.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_DETAIL_PAGE_OPTIMIZATION_PLAN](../plan/WORK_DETAIL_PAGE_OPTIMIZATION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-2356e682-2160-4ace-bdc1-840641d788cf |
| 开发日期 | 2026-12-25 |
| 状态 | 已完成 |

## 2. 实现摘要

按 PLAN-0307 §5.3 契约重构 Rock 任务面板（`rock-tasks`）的详情弹窗：

- 详情拆为「基础信息 / 状态跟踪」双 tab（复用 `SegmentedTabs` 原语），header title 优先展示任务编号（无则回退标题 / id）。
- 基础信息：字段网格（ID / 编号 / 负责人 / 执行 Bot / 项目 / 优先级 / 标签 / 截止 / 创建 / 阻塞原因）→ 标题与状态徽章 → 描述 → 关联技能。
- 状态跟踪：按 `history` 倒序列出状态变化，每行展示「人/bot 操作｜操作后状态｜时间｜备注」；旧数据缺 `status` 时回退 `to`，缺失 `note` 显示 `—`。
- 移除「工作记录」（agent 上报事件）的展示、轮询加载与 `listWorkRecords` 客户端依赖；服务端归档能力保留。
- `TaskSummary` 增 `number` / `tags` / `history`，新增 `TaskHistoryEntry`；`summaryFrom` 安全解析三个字段。
- 执行器品牌名与新增界面文案全部走 locale，样式走 CSS Module。

## 3. 代码改动点

### 前端（Rock 仓库）

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/src/types.ts` | 新增 `TaskHistoryEntry`（`from/to/action/at` + 可选 `source/actorType/actorId/note/status`）；`TaskSummary` 增 `number?` / `tags?` / `history?` |
| `rock/packages/rock/rock-tasks/src/tasks.ts` | `summaryFrom` 解析 `number` / `tags` / `history`；新增 `parseTaskTags` / `parseTaskHistory`，丢弃非字符串标签与缺字段的 history 条目 |
| `rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` | 详情 Modal 双 tab；header 任务编号；基础信息字段网格 + 标题/描述/技能；状态跟踪时间线（含操作后状态）；移除 `TaskWorkRecord`、`records` 状态/轮询/`listWorkRecords` 注入；工具品牌名改走 locale |
| `rock/packages/rock/rock-tasks/src/client/locales.ts` | 新增 tab / 字段网格 / 状态跟踪表头与动作 / 操作者 / 工具品牌名等中英文 key；`detail.description` 改为「任务详情与状态跟踪」 |
| `rock/packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 新增详情弹窗宽度、字段网格、标题行、历史时间线样式；移除工作记录与旧 `rowField` 样式 |

### 测试

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-tasks/tests/rock-tasks.spec.ts` | 新增 `summaryFrom` 解析 `number` / `tags` / `history`（含 status、缺字段/空值丢弃）用例 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| 无 | Rock 侧无数据库改动；依赖 REQ-0263 已交付的 gateway DTO 字段 |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过
- 验证说明：
  - 分支 `PLAN-0307/feat/work-detail-page-optimization`（commit `4a04233bc9`）：`pnpm exec vitest run packages/rock/rock-tasks/tests` → 5 文件 / 45 用例全绿。
  - 合并后（Rock `development` `e3db53565f`）：`pnpm exec vitest run packages/rock/rock-tasks/tests` → 5 文件 / 46 用例全绿；client tsc 通过；`verify-client-ui-i18n` 1394 个源文件通过。
  - `pnpm exec tsc -p packages/rock/rock-tasks/tsconfig.client.json --noEmit` 通过。
  - `pnpm run verify-client-ui-i18n`：在集成工作区（含并行任务的既有硬编码修复）1394 个 Client UI 源文件通过；本分支 base 上仅剩 2 条**既有**硬编码（`rock-console/RockBrandName.tsx` 的 "Rock"、`rock-project-manager/filter.ts` 的 "projects/"，均由其他在途任务修复，非本次引入）；本次改动的 `TasksSection.tsx` / `locales.ts` 单独跑 `findUiI18nViolations` 为 0 违规。
  - lefthook pre-commit（staged oxlint + whitespace + vendor manifest）通过。

## 5. 踩坑记录

- 移除工作记录展示时，一并移除了客户端 `TasksSectionInjected.listWorkRecords` 与 1.5s 轮询；`rock-tasks` 服务端的 `listWorkRecords` 与 `TaskWorkRecord`/`TaskArchiveStore` 仍保留（任务归档数据仍用于其他消费）。
- 旧 history 无 `status`：`historyStatusAfter` 优先 `status`，缺失回退 `to`，避免状态列显示空值。
- 状态时间线倒序展示（最新在上），与 Seagull 端最近操作优先的阅读路径一致。
- 执行会话关联（plan §5.3 ⑤，best effort）：`TaskSummary` 无 `sessionId` 字段，网关任务 DTO 也未提供会话列表，本需求验收条件未包含，本次未实现；后续需要网关补 sessions 字段或调用云端 sessions 端点。
- 已合并到 Rock `development`（merge commit `e3db53565f`）；分支基于 `7956209833`，合并时保留 `005e118e5a` 的 session loop 修复，只改 6 个客户端/类型/测试文件，未触碰 `src/index.ts`。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
