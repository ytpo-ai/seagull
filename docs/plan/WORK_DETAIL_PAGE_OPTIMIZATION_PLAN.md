# Plan: WORK_DETAIL_PAGE_OPTIMIZATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0307 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-b6154653-15b2-45b0-a66b-6ba3f81a392e |
| 状态 | approved |
| 优先级 | medium |
| 创建日期 | 2026-12-24 |

## 2. 背景

工作队列（Work Queue）的任务/需求详情页在 Seagull 与 Rock 两端均为「单栏堆叠」展示，信息密度低、阅读路径不清晰：

- Seagull 端 `WorkQueue.tsx` 的 `TaskDetailModal` 用右侧抽屉（`Sheet`，宽 `max-w-xl`≈576px），把徽章、描述、技能、元信息、操作、子任务、状态历史、Agent 工具回传事件全部堆在一条纵轴上。
- Rock 端 `rock-tasks` 的 `TasksSection.tsx` 详情用 `Modal`，同样单栏堆叠，底部挂的是「工作记录」（agent 上报的 session 事件，如 tool.call/step）。
- 用户希望：抽屉加宽、内容按「基础信息 / 状态跟踪」两个 tab 组织、header 突出任务编号、状态跟踪只展示「任务状态变化」而非 agent 上报事件，并最好能从任务详情关联到 bot 的执行会话。

## 3. 目标

1. Seagull 详情抽屉加宽到页面 1/2。
2. Seagull + Rock 详情统一为「基础信息 + 状态跟踪」两个 tab。
3. 详情 header 展示「任务编号 + 关闭按钮」。
4. 基础信息：顶部字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签），随后任务标题、任务描述。
5. 状态跟踪：展示任务状态变化（人/bot 操作｜操作后状态｜时间｜备注），不再展示 agent 上报事件。
6. 任务 ↔ bot 执行会话关联：Seagull 端可跳转会话详情页；Rock 端尽力而为（展示 sessionId，可跳则跳）。

## 4. 执行步骤

1. [x] 后端：`WorkItemHistoryEntry` 增 `status` 字段，所有 history 写入点补「操作后状态」。
2. [x] 后端：新增 `GET /work-queue/:id/sessions`（查 `connector_session` 的任务执行会话）。
3. [x] 后端：`connector-gateway` 的 `toTaskDto` 透出 `number`/`tags`/`history`（含 status）供 Rock 用。
4. [x] Seagull 前端：`TaskDetailModal` 重构为双 tab + header 编号 + 抽屉 1/2 宽 + 状态跟踪时间线 + 会话入口。
5. [x] Rock 前端：详情 `Modal` 重构为双 tab + header 编号 + 状态跟踪时间线（移除工作记录展示）。
6. [x] 测试与文档：后端 spec、Rock spec、`_INDEX`/feature/dailylog 更新。

## 5. 文件级实施指导

> development 在独立 session 执行，以下为逐文件改动点与接口契约。

### 5.1 Seagull 后端（`app/backend`）

| 文件 | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItemHistoryEntry` 增加 `status?: WorkItemStatus`（`@Prop({ enum: [...同 WorkItem.status 枚举] })`），语义 = 该次操作后的状态；旧数据无此字段，读取方需兼容 | `WorkItemHistoryEntry.status?: WorkItemStatus` | schema 编译通过；旧 history 无 status 不报错 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | 所有 `$push.history` 写入点补 `status`：`create()`→`'pending'`；`run()`→`'in-progress'`；`transition()`→`to`（目标状态）；`block()`/`unblock()`→`item.status`（状态不变）；`sweepStalled()`→`'pending'`。另新增 `listTaskSessions(id)`：`connectorSessionModel.find({ taskId: id, scenario: 'task-execution' }).sort({ createdAt: -1 })`，映射返回 | `listTaskSessions(id): Promise<Array<{ sessionId: string; agentId: string; status: string; createdAt?: string; updatedAt?: string }>>` | 每条 history 均有 status；`listTaskSessions` 按任务返回执行会话 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.controller.ts` | 新增 `@Get(':id/sessions')` 路由 | `GET /work-queue/:id/sessions → Array<{sessionId,agentId,status,createdAt,updatedAt}>` | 接口返回执行会话列表 |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `toTaskDto` 增透出 `number`、`tags`、`history`（逐条映射 `from/to/action/at/source/actorType/actorId/note/status`）；对应把 `toTaskDto` 入参类型补 `number?/tags?/history?` | Rock DTO 新增字段见 §5.3 类型定义 | Rock `pollTasks` 返回含 number/history |

### 5.2 Seagull 前端（`app/frontend`）

| 文件 | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/services/workQueueService.ts` | `WorkItemHistoryEntry` 增 `status?: WorkItemStatus`；新增 `TaskSession` 接口与 `listSessions(id)` 方法（`GET /work-queue/:id/sessions`） | `interface TaskSession { sessionId: string; agentId: string; status: string; createdAt?: string; updatedAt?: string }`；`listSessions(id): Promise<TaskSession[]>` | 类型编译通过；接口可调通 |
| `app/frontend/src/pages/WorkQueue.tsx` | 重构 `TaskDetailModal`：① `Sheet` 传 `title={item.number || item.id}`（header 任务编号，关闭按钮由 Sheet 自带）与 `width="max-w-[50vw]"`；② 内部 `activeTab: 'basic' | 'tracking'` 两个 tab；③ 基础信息 tab = 字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签/截止/阻塞原因）→ 任务标题（h2）→ 任务描述（`MarkdownPreview`）→ 关联技能 → 操作按钮 → 子任务 → 「执行会话」列表（`listSessions`，点击 `navigate('/agents/'+s.agentId+'/sessions/'+s.sessionId)`）；④ 状态跟踪 tab = history 时间线（列：人/bot 操作｜操作后状态｜时间｜备注），**删除**「Agent 工具回传事件」区块及 `events`/`listEvents` 相关逻辑 | 详情抽屉 1/2 宽；双 tab；状态跟踪展示 status 变化 | 打开详情见双 tab；状态跟踪每行有「操作后状态」；执行会话可跳转 |

> 注：`Sheet.tsx` 无需改动（已支持 `width` prop），仅 `TaskDetailModal` 传入 `max-w-[50vw]` 即可实现 1/2 宽。

### 5.3 Rock（`rock/` 仓库）

| 文件 | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `rock/packages/rock/rock-tasks/src/types.ts` | `TaskSummary` 增 `number?: string`、`tags?: string[]`、`history?: TaskHistoryEntry[]`；新增 `TaskHistoryEntry` 接口 | `interface TaskHistoryEntry { from: string; to: string; action: string; at: string; source?: string; actorType?: string; actorId?: string; note?: string; status?: string }` | 类型编译通过 |
| `rock/packages/rock/rock-tasks/src/tasks.ts` | `summaryFrom` 解析 `number`（string）、`tags`（string[]）、`history`（array→TaskHistoryEntry[]，逐条安全解析） | 与 `toTaskDto` 字段对齐 | 解析单元测试通过 |
| `rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` | 详情 `Modal`：① `title` 改为 `{number || title}`；② 内部双 tab（基础信息 / 状态跟踪）；③ 基础信息 = 字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签/截止）→ 标题 → 描述 → 技能；④ 状态跟踪 = history 时间线（人/bot 操作｜操作后状态｜时间｜备注），**移除** `records`（工作记录）展示及其加载逻辑；⑤ 执行会话：若有 `sessionId` 数据则展示，可跳则跳（尽力而为） | 复用 `SegmentedTabs` 原语做双 tab；history 渲染 | 详情双 tab；状态跟踪展示 status 变化；无硬编码文案（`verify-client-ui-i18n` 通过） |
| `rock/packages/rock/rock-tasks/src/client/locales.ts` | 新增 i18n key：tab（基础信息/状态跟踪）、状态跟踪表头（操作/操作后状态/时间）、会话等 | 文案走 `t()`，不硬编码 | `verify-client-ui-i18n` 通过 |
| `rock/packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 新增详情字段网格、tab 内容、状态跟踪时间线样式 | — | 样式生效 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0263 | Seagull 工作队列详情页优化（后端 history.status + sessions 端点 + gateway DTO + 前端双 tab 详情） | [链接](../requirement/REQ-0263_SEAGULL_WORK_DETAIL_PAGE.md) | done |
| REQ-0264 | Rock 任务面板详情页优化（类型/解析 + 双 tab + header 编号 + 状态跟踪） | [链接](../requirement/REQ-0264_ROCK_WORK_DETAIL_PAGE.md) | done |

## 7. 关键影响点

- **后端**：`work-item.schema`（history.status）、`work-queue.service/controller`（sessions 端点 + status 写入）、`connector-gateway.service`（DTO 透出）。
- **前端**：Seagull `WorkQueue.tsx` + `workQueueService.ts`；Rock `rock-tasks`（types/tasks/TasksSection/locales/css）。
- **数据库**：`work_items.history[].status` 为新字段（旧数据无，读取方兼容）。
- **API**：新增 `GET /work-queue/:id/sessions`；`toTaskDto` 增字段（向后兼容）。
- **文档**：`docs/plan/_INDEX.md`、`docs/requirement/_INDEX.md`、`docs/feature/WORK_QUEUE.md`、`docs/dailylog/`。

## 8. 风险与依赖

- **会话跳转映射（REQ-0263 的「最好」项）**：`connector_session.sessionId` 是外部工具（DSH/Codex 等）的会话 id，而 Seagull 会话详情页 `/agents/:agentId/sessions/:sessionId` 读的是 `GET /agents/runtime/sessions/:sessionId`（Seagull runtime session）。开发时需核对两者是否对齐（参考 PLAN-0296 会话轨迹入库）；若无法直接跳转，退化为展示 sessionId + 一键复制，或跳 `/agents/:agentId` 的会话 tab 并按 sessionId 检索。
- **旧 history 兼容**：存量 `work_items` 的 history 无 `status`，前端状态跟踪对缺失 `status` 的行降级展示（如按 action 推断或显示 `—`）。
- **Rock 依赖 Seagull gateway DTO**：REQ-0264 依赖 REQ-0263 的 `toTaskDto` 透出 `number/tags/history`；两者可并行开发，契约以本 plan §5.3 为准。

## 9. 备注

- 分支：`PLAN-0307/feat/work-detail-page-optimization`（自 `development` 切出；已 merge 回 `development`，merge commit `e3db53565f`）。
- 任务拆分 2 个开发 task：REQ-0263（Seagull 仓库）、REQ-0264（Rock 仓库）。
