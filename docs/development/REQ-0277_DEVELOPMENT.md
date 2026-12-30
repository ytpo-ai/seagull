# Development: REQ-0277_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0277_DEVELOPMENT |
| 关联 Requirement | [REQ-0277](../requirement/REQ-0277_WORK_QUEUE_UI_SIMPLIFY.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [WORK_QUEUE_UI_SIMPLIFY_PLAN](../plan/WORK_QUEUE_UI_SIMPLIFY_PLAN.md)（PLAN-0313） |
| 所属项目 | Seagull |
| Agent Name | opencode |
| Agent Session | ses_d396cb446ffe861w3HJrPv36zx |
| 开发日期 | 2026-12-30 |
| 状态 | 已完成 |

## 2. 实现摘要

按 PLAN-0313 对工作队列做 5 点收敛：

1. **去需求分类**：`WorkQueue.tsx` 移除类型筛选/类型徽标/「拆解」入口及新建/编辑中的 requirement 分支，列表与看板查询固定 `type:'task'`（DB / 后端 `type` 字段保留）。
2. **验收语义统一**：新增 `work-queue-display.ts` 共享 helper，`statusText(item)` / `statusBadgeVariant(item)` 对 `done` 终态按 `resolution` 返回单一「已验收」（绿）/「已驳回」（红），看板卡片、列表行、详情页 header 统一使用，不再出现双徽标；副标题改为「人类员工验收完成的工作才是真正完成」。
3. **详情独立页**：新增 `WorkItemDetailPage.tsx` + 路由 `/work-queue/:id`，从原 `TaskDetailModal` 迁移基础信息/状态跟踪双 tab、执行会话、完成备注、子任务与内联动作；顶部带返回/编辑/归档按钮；标题点击改为 `navigate('/work-queue/:id')`；移除 `TaskDetailModal`；抽取 `useWorkItemNameMaps` 共享 hook。
4. **bot-completed 后禁编辑**：后端 `update()` 增加 `EDITABLE_STATUSES = ['pending','in-progress']` 守卫，其余状态抛 `ConflictException`（409）；前端看板卡片/列表行/详情页编辑按钮仅在可编辑状态展示。
5. **删除→归档**：列表/看板/详情「删除」改「归档」，确认弹窗与提示文案改为归档语义（仍复用 `cancel` 软删除）；`STATUS_LABELS.cancelled` 改为「已归档」。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.ts` | 新增导出常量 `EDITABLE_STATUSES = ['pending', 'in-progress']`；`update()` 先 `get(id)` 并校验状态，非可编辑状态抛 `ConflictException(\`Task in status '${item.status}' cannot be edited\`)` |
| `app/backend/apps/agents/src/modules/work-queue/work-queue.service.spec.ts` | 既有 update 用例补充 `findOne` pending mock；新增 in-progress 允许编辑用例；新增 `it.each` 覆盖 bot-completed / awaiting-review / done / cancelled 返回 409 且不写库 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/lib/work-queue-display.ts`（新增） | 从 `WorkQueue.tsx` 抽取状态/优先级/动作/会话文案、`statusText` / `statusBadgeVariant` / `statusVariant` / `historyStatusOf`、`isEditableStatus`、时间格式化、`currentUserId` 等 helper；`cancelled` 文案统一「已归档」 |
| `app/frontend/src/hooks/use-work-item-name-maps.ts`（新增） | 抽取员工/Bot/项目/技能四查询与 `nameOf*` 解析器，供列表与详情页复用 |
| `app/frontend/src/pages/WorkQueue.tsx` | 去类型筛选/徽标/拆解、固定 `type:'task'`、副标题文案、done 单徽标、编辑仅 pending/in-progress、删除→归档及 ConfirmDialog 文案、空态文案去需求；移除 `TaskDetailModal`；`EditTaskModal` / `CreateTaskModal` 去 requirement 分支，新建固定 task 并导出 `EditTaskModal` 供详情页复用；标题点击跳转 `/work-queue/:id` |
| `app/frontend/src/pages/WorkItemDetailPage.tsx`（新增） | 独立详情页：`useParams` 取 id + `workQueueService.get(id)`；返回/编辑/归档按钮（编辑仅可编辑状态、归档仅非终态，ConfirmDialog 确认）；基础信息/状态跟踪双 tab、执行会话、完成备注、子任务查询（保留，不展示类型徽标）、提交验收/解除阻塞内联动作、错误态 |
| `app/frontend/src/App.tsx` | 导入并注册路由 `/work-queue/:id`（Layout 内、ProtectedRoute） |
| `app/frontend/src/lib/queryKeys.ts` | `workQueue` 新增 `detail(id)` query key |
| `app/frontend/test/work-queue-display.test.ts`（新增） | 单测覆盖 done 单徽标（已验收/已驳回）、cancelled→已归档、可编辑状态范围 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| — | 无迁移；`type` 字段与 `cancelled` 状态机保留不变 |

## 4. 验证结果

- [x] 单元测试通过
- [x] Lint / TypeCheck 通过
- [x] 功能验证通过
- 验证说明：
  - 后端单测：`jest apps/agents/src/modules/work-queue/work-queue.service.spec.ts --runInBand` → 1 套件 / 62 用例全绿（含新增 update 守卫用例）。
  - 后端 lint：`eslint` 两个改动文件无告警；类型检查：`tsc -p apps/agents/tsconfig.app.json --noEmit` 通过。
  - 前端构建：`npm run build`（`tsc && vite build`）通过；前端单测：`bun test app/frontend/test/work-queue-display.test.ts` → 3 用例全绿。
  - 前端无独立 lint script（package.json 仅 dev/build/preview）。

## 5. 踩坑记录

- worktree 初始无 `node_modules`，需软链主仓 `node_modules`（root / frontend / backend）后执行校验（node_modules 已被 gitignore）。
- `EditTaskModal` 仍在 `WorkQueue.tsx` 内并由详情页 import 复用，避免复制表单逻辑；标题点击跳转与详情页数据刷新统一走 `invalidate.workQueue`（包含新增 detail key）。
- 状态跟踪 tab 的 history 无 `resolution`，按 Plan 备注保持「已完成」文案；仅当前状态展示合并为单徽标。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
