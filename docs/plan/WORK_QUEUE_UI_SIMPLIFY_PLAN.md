# Plan: Work Queue UI 简化（去需求分类 + 详情独立页 + 归档 + 验收语义统一）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0313 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | session-7ff3cded-9c4c-4bff-a91c-48ea13c5b4f5 |
| 状态 | in-review |
| 优先级 | medium |
| 创建日期 | 2026-12-30 |

## 2. 背景

Seagull 管理台「工作」页（`/work-queue`）当前把「需求 / 任务」作为并列分类在前端展示，且 `done` 终态同时挂「已完成」+「已验收/已驳回」双徽标，造成「已完成」与「已验收」语义混淆。产品侧 D-028 早已明确「完成 = 被验收人接受」（人类员工验收通过才是真正完成）。此外，详情目前是右侧抽屉（Sheet），没有独立 URL，无法分享/直达。

用户提出 5 点收敛诉求：① 前端不再展示「需求/任务」分类（DB 字段保留）；② 统一「完成/验收」展示；③ 详情抽屉改为独立详情页（带 URL + 编辑/归档按钮）；④ bot 完成后禁止编辑；⑤ 「删除」按钮改「归档」。

已与用户确认：归档复用现有软删除（仅改文案）；状态合并为单一状态；前端全面移除「需求」概念（需求仅保留在 DB/后端/Rock 侧）。

## 3. 目标

1. 前端去掉「需求/任务」分类的展示、筛选与新建选择，列表/看板只面向「任务」。
2. `done` 终态按 `resolution` 只显示一个徽标：`accepted` →「已验收」、`rejected` →「已驳回」。
3. 任务详情由抽屉改为独立页 `/work-queue/:id`，带返回 + 编辑 + 归档按钮。
4. `bot-completed` 及之后状态不再允许编辑（前后端双重约束）。
5. 「删除」统一改为「归档」，「已取消」统一改为「已归档」（后端状态机不变）。
6. 任务页新增「按负责人筛选」能力（列表 + 看板）。
7. 详情页优化：状态跟踪并入基础信息、流程跟踪 actor/action 修正、描述原文显示（不渲染 MD）。
8. 列表与状态跟踪的备注/描述默认折叠（点击展开）。

## 4. 执行步骤

1. [x] 后端 `work-queue.service.update()` 增加可编辑状态守卫（仅 `pending` / `in-progress`）。
2. [x] 前端移除类型展示/筛选/新建选择/拆解，固定 `type='task'`。
3. [x] 前端合并 `done` 状态展示（已验收/已驳回单徽标）。
4. [x] 新增 `WorkItemDetailPage` + 路由 `/work-queue/:id`，标题点击跳转。
5. [x] 前端编辑按钮条件收敛为 `pending`/`in-progress`；「删除」改「归档」。
6. [x] 补/改后端 update 守卫测试，前端 `tsc` 通过。
7. [x] 更新文档（feature 追溯表 / plan·requirement 索引 / 产品 UI 文档）。
8. [x] 前端 + 后端新增「按负责人筛选」（controller `assignee` 查询参数 + 前端负责人下拉）。
9. [x] 详情页优化：状态跟踪并入基础信息（置标题上方）+ 流程跟踪「执行」actor 修正 + 描述原文显示。
10. [ ] 列表与状态跟踪的备注/描述默认折叠（点击展开）。

## 5. 文件级实施指导

> development 在独立 session 执行；按此表开工即可，无需重读全部代码。

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | `update()` 开头 `const item = await this.get(id)` 后判断：若 `item.status` 不在 `['pending','in-progress']`，抛 `ConflictException`（如 `Task in status 'bot-completed' cannot be edited`）。当前 `update()` 是元信息编辑（title/description/projectId/assignee/groupSlug/priority/dueAt/tags/skills），不含 status。 | 复用现有 `UpdateWorkItemInput`；可编辑状态常量建议抽 `EDITABLE_STATUSES`。 | 对 bot-completed/awaiting-review/done/cancelled 调 `PATCH /work-queue/:id` 返回 409；pending/in-progress 正常编辑。 |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 补 1~2 条：bot-completed 状态调用 `update()` 抛 ConflictException；pending 正常更新。 | 复用现有 mock（`workItemModel`）。 | `pnpm test` 该 spec 通过。 |
| `app/frontend/src/pages/WorkQueue.tsx` | ① 删 `typeFilter`/`typeOptions`/类型下拉（约 643-650），列表 `list()` 与 `BoardColumn` 查询固定 `type:'task'`；② 删 `TYPE_LABELS[item.type]` 徽标（BoardCard 约 251、WorkItemRow 约 954、TaskDetailModal 约 1189）；③ 删「拆解」入口（BoardCard 约 236-238、WorkItemRow 约 937-939）及相关 `onBreakdown` props/回调；④ 副标题（约 611）改「人类员工验收完成的工作才是真正完成」；⑤ 新增 `statusText(item)`/`statusBadgeVariant(item)`（done 时按 `resolution` 返回 已验收(success)/已驳回(error)），替换 WorkItemRow 状态列（约 965-975）与详情 header 的双徽标；⑥ 编辑按钮条件 `status !== 'cancelled'` → `status === 'pending' \|\| status === 'in-progress'`（BoardCard 约 328、WorkItemRow 约 1017）；⑦ 「删除」→「归档」（moreItems 约 243/944、ConfirmDialog 约 880-896），`STATUS_LABELS.cancelled` →「已归档」（约 30）；⑧ 标题点击 `onDetail` 改为 `navigate('/work-queue/'+item.id)`，移除 `TaskDetailModal`；⑨ CreateTaskModal/EditTaskModal 移除 requirement 分支（type 选择器、`isTask` 判断、`type !== 'task'` 分支），固定 task。 | 状态展示 helper 签名：`(item: WorkItem) => string` / `=> StatusBadgeVariant`；详情页路由 `/work-queue/:id`。 | 类型筛选/徽标/拆解消失；列表只显示任务；done 显示单徽标（已验收/已驳回）；编辑按钮仅在 pending/in-progress 出现；删除文案变归档、已取消变已归档。 |
| `app/frontend/src/pages/WorkItemDetailPage.tsx` | 新增：从 `TaskDetailModal` 迁移内容为独立页。用 `useParams` 取 `id`、`workQuery = useQuery(..., () => workQueueService.get(id))`；保留「基础信息/状态跟踪」双 tab、执行会话（`listSessions`）、完成备注、子任务（requirement，保留查询但不再展示类型徽标）。顶部：返回按钮（`navigate('/work-queue')`）+ 状态徽标（合并后）+「编辑」「归档」按钮；编辑打开 `EditTaskModal`(Sheet)，归档打开确认弹窗（`cancel`）；保留「提交验收」（bot-completed+executor）与「解除阻塞」（isBlocked）内联动作。名称解析（nameOf/nameOfBot/nameOfProject/nameOfSkill）抽取共享 hook（如 `useWorkItemNameMaps`，从 WorkQueue 抽出 employee/agent/project/skill 四查询 + useMemo），避免重复。 | 复用 `workQueueService.get(id)`、`listSessions(id)`；hook `useWorkItemNameMaps()` 返回四个 `nameOf*`。 | 访问 `/work-queue/:id` 直达详情；返回按钮回列表；编辑/归档可用且状态守卫一致。 |
| `app/frontend/src/App.tsx` | 新增路由：`<Route path="/work-queue/:id" element={<ProtectedRoute><WorkItemDetailPage /></ProtectedRoute>} />`（放在 `/work-queue` 之下，Layout 内）。 | — | 直链 `/work-queue/<id>` 可打开详情页。 |
| `app/frontend/src/services/workQueueService.ts` | 契约不变（`type` 字段保留，`get(id)` 已存在）。无改动或仅补注释。 | — | 无回归。 |
| `docs/feature/WORK_QUEUE.md` | 追溯表新增 PLAN-0313 → REQ-0277 行。 | — | 追溯链完整。 |
| `docs/product/ui/WORK_QUEUE.md` | 更新：去掉类型筛选/徽标、done 合并展示（已验收/已驳回）、详情抽屉→独立页、删除→归档、编辑仅 pending/in-progress。 | — | 与实现一致。 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0277 | 工作队列 UI 简化（去需求分类 + 详情独立页 + 归档 + 验收语义统一 + bot 完成后禁编辑） | [链接](../requirement/REQ-0277_WORK_QUEUE_UI_SIMPLIFY.md) | done |
| REQ-0278 | 工作队列负责人筛选（列表 + 看板） | [链接](../requirement/REQ-0278_WORK_QUEUE_ASSIGNEE_FILTER.md) | done |
| REQ-0280 | 工作队列详情页优化（状态跟踪并入 + 流程跟踪 actor 修正 + 描述原文显示） | [链接](../requirement/REQ-0280_WORK_QUEUE_DETAIL_PAGE_POLISH.md) | done |
| REQ-0281 | 工作队列列表/状态跟踪 备注与描述默认折叠 | [链接](../requirement/REQ-0281_WORK_QUEUE_COLLAPSE_NOTES_DESC.md) | draft |

## 7. 关键影响点

- **后端**：`work-queue.service.update()` 增加状态守卫（前后端双重约束「bot 完成后禁编辑」）。
- **前端**：`WorkQueue.tsx` 大改 + 新增 `WorkItemDetailPage.tsx` + `App.tsx` 路由；移除需求概念与拆解入口。
- **数据库**：无迁移（`type` 字段保留；`cancelled` 语义不变）。
- **API**：无新增/删除端点；`PATCH /work-queue/:id` 增加可编辑状态限制；`GET /work-queue` 增加可选 `assignee` 查询参数（REQ-0278）。
- **文档**：feature 追溯表、plan/requirement 索引、产品 UI 文档更新。

## 8. 风险与依赖

- **Rock 侧不在此范围**：Rock 本地工作台的任务面板（`rock-tasks`）保持自身行为；本 plan 仅改 Seagull 云端前端 + 后端守卫。
- **旧 requirement 数据**：列表固定 `type='task'` 后，历史 requirement 条目不再出现在 Seagull 列表；其 `type` 字段仍在 DB，不影响后端/Rock 读取。
- **bot `task.update mode=edit`** 同样走 `workQueueService.update()`，守卫会一并限制 bot 在 bot-completed 后元信息编辑（bot 应改用 reprocess/transition）；属预期行为，需在测试中确认。

## 9. 备注

- 分支：`PLAN-0313/feat/work-queue-ui-simplify`。
- 状态合并仅作用于「当前状态」展示（列表/看板/详情 header）；「状态跟踪」tab 展示历史 transition（history 无 resolution），维持「已完成」文案不变。
