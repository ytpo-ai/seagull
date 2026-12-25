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
| REQ-0267 | Seagull 任务详情 UI 细节优化（去待验收按钮 + 备注行下 + 完成备注 + 去 from/to） | [链接](../requirement/REQ-0267_SEAGULL_WORK_DETAIL_UI_POLISH.md) | draft |
| REQ-0268 | Rock 任务详情抽屉对齐（右侧抽屉 + 字段/分区 + 备注行下 + 去 from/to） | [链接](../requirement/REQ-0268_ROCK_WORK_DETAIL_UI_POLISH.md) | draft |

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

## 10. Enhance 增补（2026-12-25，REQ-0267 / REQ-0268）

REQ-0263 / REQ-0264 交付后，用户复核提出 5 项细节优化。本次按 enhance 增补：**不新建 plan、复用 PLAN-0307**；分支 `PLAN-0307/feat/work-detail-page-optimization` 已随原交付 merge 删除，本次在 Seagull / Rock 两仓自 main **重建同号分支**承载增补。

### 10.1 范围（已与用户确认）

1. **待验收（awaiting-review）任务详情去掉「验收通过」「继续」按钮**。验收流程仍从列表行「验收」入口打开 `ReviewModal`（通过/驳回/继续执行），不在详情抽屉内重复提供。
2. **状态跟踪 tab 去掉「备注」列**，备注（`note || reason`）显示在对应操作行下方（整行宽度）；无备注不渲染备注行。
3. **任务完成备注显示在基础信息 tab、执行会话区块上方**。口径：`history` 中最近一条 `action === 'bot-completed'` 且 `note` 非空的记录（与 MCP `task.get` 的 `completionNote` 一致）；无则不渲染。
4. **状态跟踪只记录和展示操作**：不再写入/透出/展示 history 的 `from`、`to`；保留 `action`、`actorType`/`actorId`、`note`、`status`、`at`。存量旧数据的 `from`/`to` 读取方忽略，不做数据迁移。
5. **Rock 端详情与 Seagull 交互一致**：`Modal` 居中弹窗 → 右侧抽屉；基础信息字段/分区与 Seagull 对齐；状态跟踪与完成备注同步第 2/3/4 项。**Rock 本次不补「执行会话」区块**（用户确认）；执行会话保持仅 Seagull 提供。

### 10.2 执行步骤

1. [ ] Seagull 后端：`WorkItemHistoryEntry` 移除 `from`/`to`；所有 history 写入点与 `toTaskDto` 去掉字段；更新单测。
2. [ ] Seagull 前端：`TaskDetailModal` 去待验收按钮、状态跟踪备注改行下、加完成备注、去 from/to 渲染；`workQueueService` 类型同步。
3. [ ] Rock 前端：详情 Modal 改右侧抽屉；基础信息字段/分区对齐 Seagull；状态跟踪备注改行下；加完成备注；`TaskHistoryEntry`/解析去 from/to 依赖（兼容旧数据带 from/to）。
4. [ ] 测试与文档：后端 spec、Rock 单测与 `verify-client-ui-i18n`、UI 文档（`docs/product/ui/WORK_QUEUE.md`、`ROCK_TASK_PANEL.md`）详情段、开发记录、dailylog。

### 10.3 文件级实施指导

#### 10.3.1 Seagull（REQ-0267）

| 文件 | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/schemas/work-item.schema.ts` | `WorkItemHistoryEntry` 删除 `from` / `to` 两个 `@Prop`；保留 `action/at/source/actorType/actorId/note/reason/status` | history 条目不再含 `from`/`to` | schema 编译通过；旧文档含 from/to 时读取忽略、不报错 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `create`/`run`/`transition`/`block`/`unblock`/`sweepStalled` 全部 history 写入去掉 `from`/`to`；`transition()` 等方法的 `from`/`toExecutor` 参数继续用于归属/审计逻辑，不得删 | 写入 history 字段：`action/at/source/actorType/actorId/note/reason?/status` | 各流转 history 不再有 from/to；执行者/负责人流转结果不变 |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.ts` | `toTaskDto` 的 history 入参类型与映射去掉 `from`/`to` | DTO history 含 `action/at/source/actorType/actorId/note/status` | 网关任务 DTO 不再返回 from/to |
| `app/backend/apps/agents/src/modules/work-queue/contracts/work-item.types.ts` | 更新 `createdBy` 注释（原「写 history created 的 from」）为 actorId 口径 | — | 注释无过时 from 描述 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 删除/改写对 `$push.history.to` 的断言（约 L459、L985），改为断言 `action`/`status`/执行者；可补「history 无 from/to」断言 | — | 相关 spec 全绿 |
| `app/backend/apps/agents/src/modules/connectors/gateway/connector-gateway.service.spec.ts` | 更新 DTO history 期望（去掉 from/to） | — | spec 全绿 |
| `app/frontend/src/services/workQueueService.ts` | `WorkItemHistoryEntry` 删除 `from`/`to` | — | tsc 通过 |
| `app/frontend/src/pages/WorkQueue.tsx` | ① `TaskDetailModal` 的 actions 删除 `awaiting-review` 的「验收通过」「继续」（`isAssignee` 若无其他用途一并删除）；保留 bot-completed 的「提交验收」与阻塞的「解除阻塞」；② `actorLabel` 不再回退 `h.from`/`h.to`，只用 `actorType`/`actorId`；③ 状态跟踪去掉「备注」列与 `fromName → toName` 行，备注 `note || reason` 以整行子行显示在操作行下方（无备注不显示）；④ 基础信息 tab 在「执行会话」上方渲染「完成备注」（最近一条 `action === 'bot-completed'` 且非空 `note`） | 完成备注口径与 `task-tool-handler.get().completionNote` 一致 | 待验收详情无验收通过/继续；状态跟踪 3 列且备注在行下；无 from/to；有完成备注时显示在会话上方 |
| `docs/product/ui/WORK_QUEUE.md` | §6 详情段更新为新交互（右侧抽屉 50vw、双 tab、字段网格、完成备注、状态跟踪备注行下、无 from/to） | — | UI 文档与实现一致 |

#### 10.3.2 Rock（REQ-0268）

| 文件 | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `rock/packages/rock/rock-tasks/src/types.ts` | `TaskHistoryEntry` 删除 `from`/`to`；保留 `action/at/source/actorType/actorId/note/status` | — | 类型编译通过 |
| `rock/packages/rock/rock-tasks/src/tasks.ts` | `parseTaskHistory` 只要求 `action`/`at` 为字符串，不再要求 `from`/`to`，映射时忽略它们（兼容网关新旧数据） | 合法条目判定：`typeof action === 'string' && typeof at === 'string'` | 无 from/to 的新 history 可解析；带 from/to 的旧数据仍可解析且不输出 from/to |
| `rock/packages/rock/rock-tasks/src/client/TasksSection.tsx` | ① 详情 `Modal` 改右侧抽屉：复用 `rock-bot-manager/BotDetailDrawer` 的 `Modal headless` + 固定右侧 CSS 模式，自定义 header（编号/标题 + 关闭按钮）；② 基础信息字段/分区对齐 Seagull：顶部 badges（类型/状态/阻塞/resolution）→ 字段网格（ID/编号/负责人/执行Bot/项目/优先级/标签/截止(有值显示)/阻塞原因(阻塞时显示)）→ 标题 → 描述 → 技能 → 完成备注；移除 Rock 独有的创建时间字段；③ 状态跟踪去掉备注列，备注显示在操作行下方；④ 加「完成备注」（最近一条 `bot-completed` 非空 note）；⑤ 不补执行会话区块 | 完成备注口径同 Seagull；执行会话不在 Rock 范围 | 详情为右侧抽屉（非居中弹窗）；字段/分区与 Seagull 一致；状态跟踪 3 列且备注行下；无 from/to |
| `rock/packages/rock/rock-tasks/src/client/locales.ts` | 新增抽屉关闭、完成备注、备注标签等 key；清理不再使用的 `detail.tracking.note` 列表头语义（若改作行下标签则复用） | 中/英字典同步 | `verify-client-ui-i18n` 通过，无硬编码文案 |
| `rock/packages/rock/rock-tasks/src/client/rock-tasks.module.css` | 新增右侧抽屉样式（宽 `min(50vw, 100vw)`、全高、顶部对齐 `--dsh-frame-chrome-top`）；状态跟踪改为 3 列网格 + 行下备注样式；完成备注样式 | — | 抽屉样式生效、可滚动 |
| `rock/packages/rock/rock-tasks/tests/rock-tasks.spec.ts` | 更新 history 解析用例：期望去掉 from/to；新增「无 from/to 可解析」「缺 action/at 被丢弃」用例 | — | rock-tasks 单测全绿 |
| `docs/product/ui/ROCK_TASK_PANEL.md` | 补充/更新详情抽屉段（右侧抽屉、双 tab、字段展示、完成备注、状态跟踪备注行下、无执行会话） | — | UI 文档与实现一致 |

### 10.4 增补 Requirement

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0267 | Seagull 任务详情 UI 细节优化（待验收按钮移除 + 状态跟踪备注行下 + 完成备注 + 去 from/to） | [链接](../requirement/REQ-0267_SEAGULL_WORK_DETAIL_UI_POLISH.md) | draft |
| REQ-0268 | Rock 任务详情抽屉对齐（右侧抽屉 + 字段/分区对齐 + 状态跟踪备注行下 + 完成备注 + 去 from/to） | [链接](../requirement/REQ-0268_ROCK_WORK_DETAIL_UI_POLISH.md) | draft |

### 10.5 关键影响点与风险

- **跨仓契约**：Seagull 网关 `toTaskDto` 停止透出 `from`/`to` 后，Rock 解析旧版本必须不依赖 from/to；两任务按 `groupSlug=PLAN-0307` 串行，先 Seagull 后 Rock。
- **存量数据**：旧 `work_items.history` 仍存有 from/to，schema 移除后不迁移；旧数据不再展示 from/to。
- **完成备注口径**：与 MCP `task.get` 的 `completionNote` 一致（最近一条 `bot-completed` 非空 note）；不展示 `accepted` 的验收备注。
- **范围约束**：Rock 只对齐抽屉/字段/状态跟踪，不补执行会话（无新增网关接口）。
- **分支**：增补复用 `PLAN-0307/feat/work-detail-page-optimization`，两仓原分支已 merge 删除，本次自 main 重建。
